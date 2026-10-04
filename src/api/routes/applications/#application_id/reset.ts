/*
	Harmony: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2026 Harmony and Harmony Contributors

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

import { Application } from "#harmony/util";
import { route } from "#harmony/api";
import { Request, Response, Router } from "express";
import { HTTPError } from "#lambert-server";
import crypto from "crypto";

const router: Router = Router({ mergeParams: true });
//TODO stub
router.get(
    "/",
    route({
        responses: {
            200: {
                body: "ApplicationSkusResponse",
            },
        },
        permission: null,
    }),
    async (req: Request, res: Response) => {
        const app = await Application.findOneOrFail({
            where: { id: req.params.application_id as string },
            select: { secret: true, id: true, owner: true, team: true },
            relations: { bot: true, team: true },
        });
        if (!app.isAuthed(req.user)) throw new HTTPError("Not authorized for this app");
        app.secret = crypto.randomBytes(40).toString("hex");
        await app.save();
        res.json({
            secret: app.secret,
        });
    },
);

export default router;
