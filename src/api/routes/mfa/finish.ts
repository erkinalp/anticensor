/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Spacebar and Spacebar Contributors

	This program is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published
	by the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	This program is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { route } from "#harmony/api";
import { BackupCode, generateToken, SecurityKey, User, verifyWebAuthnToken, WebAuthn } from "#harmony/util";
import { Request, Response, Router } from "express";
import { ExpectedAssertionResult } from "fido2-lib";
import { HTTPError } from "#lambert-server";
import { MFAFinishSchema } from "#harmony/schemas";
import { verifyToken } from "node-2fa";
import bcrypt from "bcrypt";
import { unsafeMakeToken } from "../../../util/util/unsafeMakeToken.js";

const router = Router({ mergeParams: true });

function toArrayBuffer(buf: Buffer) {
    const ab = new ArrayBuffer(buf.length);
    const view = new Uint8Array(ab);
    for (let i = 0; i < buf.length; ++i) {
        view[i] = buf[i];
    }
    return ab;
}

router.post(
    "/",
    route({
        requestBody: "MFAFinishSchema",

        permission: null,
    }),
    async (req: Request, res: Response) => {
        const { mfa_type, data, ticket } = req.body as MFAFinishSchema;

        const user = await User.findOneOrFail({
            where: {
                totp_last_ticket: ticket,
            },
            select: { id: true, totp_secret: true, data: true },
            relations: { settings: true },
        });

        switch (mfa_type) {
            case "webauthn": {
                await User.update({ id: user.id }, { totp_last_ticket: "" });
                if (!WebAuthn.fido2) {
                    // TODO: I did this for typescript and I can't use !
                    throw new Error("WebAuthn not enabled");
                }
                const ret = await verifyWebAuthnToken(ticket);
                if (!ret) throw new HTTPError(req.i18n.login.INVALID_TOTP_CODE(), 60008);

                const clientAttestationResponse = JSON.parse(data);

                if (!clientAttestationResponse.rawId) throw new HTTPError("Missing rawId", 400);

                clientAttestationResponse.rawId = toArrayBuffer(Buffer.from(clientAttestationResponse.rawId, "base64url"));

                const securityKey = await SecurityKey.findOneOrFail({
                    where: {
                        key_id: Buffer.from(clientAttestationResponse.rawId, "base64url").toString("base64"),
                        user_id: user.id,
                    },
                });

                const assertionExpectations: ExpectedAssertionResult = JSON.parse(Buffer.from(clientAttestationResponse.response.clientDataJSON, "base64").toString());

                const authnResult = await WebAuthn.fido2.assertionResult(clientAttestationResponse, {
                    ...assertionExpectations,
                    factor: "second",
                    publicKey: securityKey.public_key,
                    prevCounter: securityKey.counter,
                    userHandle: securityKey.key_id,
                });

                const counter = authnResult.authnrData.get("counter");

                securityKey.counter = counter;

                await securityKey.save();
                break;
            }
            case "totp": {
                await User.update({ id: user.id }, { totp_last_ticket: "" });
                const ret = verifyToken(user.totp_secret || "", data);
                if (!ret || ret.delta != 0) throw new HTTPError(req.i18n.login.INVALID_TOTP_CODE(), 60008);
                break;
            }
            case "password": {
                await User.update({ id: user.id }, { totp_last_ticket: "" });
                if (!ticket.endsWith("-password")) throw new HTTPError("password isn't allowed");
                const same_password = await bcrypt.compare(data, user.data.hash || "");
                if (!same_password) throw new HTTPError("bad password");
                break;
            }
            case "backup": {
                const backup = await BackupCode.findOneOrFail({
                    where: {
                        code: data,
                        expired: false,
                        consumed: false,
                        user_id: user.id,
                    },
                });
                backup.expired = true;
                await backup.save();
                break;
            }
            case "sms":
                throw new HTTPError("SMS is not supported");
            default:
                mfa_type satisfies never;
        }

        res.json({
            token: await unsafeMakeToken(user.id, undefined),
        });
    },
);

export default router;
