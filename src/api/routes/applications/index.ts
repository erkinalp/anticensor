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

import { randomString, route } from "#harmony/api";
import { Application, Config, createAppBotUser, trimSpecial } from "#harmony/util";
import { Request, Response, Router } from "express";
import { ApplicationCreateSchema } from "#harmony/schemas";

const router: Router = Router({ mergeParams: true });

router.get(
    "/",
    route({
        responses: {
            200: {
                body: "APIApplicationArray",
            },
        },
        permission: null,
    }),
    async (req: Request, res: Response) => {
        const results = await Application.find({
            where: { owner: { id: req.user_id } },
            relations: { owner: true, bot: true },
        });
        results.forEach((_) => {
            if (_.verify_key !== "IMPLEMENTME") return;
            _.verify_key = randomString(30);
            _.save();
        });
        res.json(results.map((_) => _.toJSON())).status(200);
    },
);

router.post(
    "/",
    route({
        requestBody: "ApplicationCreateSchema",
        responses: {
            200: {
                body: "Application",
            },
        },
        permission: null,
    }),
    async (req: Request, res: Response) => {
        //TODO respect team_id
        const body = req.body as ApplicationCreateSchema;

        const app = Application.create({
            name: trimSpecial(body.name),
            description: "",
            bot_public: true,
            owner: req.user,
            verify_key: randomString(30),
            flags: 0,
        });

        // april 14, 2023: discord made bot users be automatically added to all new apps
        if (Config.get().general.autoCreateBotUsers) {
            await createAppBotUser(app, req);
        } else await app.save();

        res.json(app.toJSON());
    },
);

export default router;
