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

import { Router, Response, Request } from "express";
import { route } from "#harmony/api";
import { Device } from "../../../../../util/entities/Device.js";
import { loadOrGenerateVapidKeypair } from "#harmony/util";
import { RegisterVapidSchema } from "#harmony/schemas";
import { default as push } from "web-push";

const router = Router({ mergeParams: true });

router.get("/", route({ permission: null }), async (req: Request, res: Response) => {
    const pair = await loadOrGenerateVapidKeypair();

    res.json({
        public: pair.publicKey,
    });
});
router.post("/", route({ permission: null, requestBody: "RegisterVapidSchema" }), async (req: Request, res: Response) => {
    const body = req.body as RegisterVapidSchema;
    const d = await Device.getDevice(body.token);
    d.webSub(body.subscription_info);
    res.sendStatus(204);
});

export default router;
