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

import { Router, Request, Response } from "express";
import { route } from "#harmony/api";
import { OAuth2Grant } from "#harmony/util";
const router = Router({ mergeParams: true });

router.get("/", route({ permission: null }), async (req: Request, res: Response) => {
    res.json((await OAuth2Grant.find({ where: { user_id: req.user_id }, relations: { application: true } })).map((_) => _.toPublic()));
});

router.delete(
    "/:token_id",
    route({
        permission: null,
    }),
    async (req: Request, res: Response) => {
        const o = await OAuth2Grant.findOneOrFail({ where: { id: req.params.app_id as string, user_id: req.user_id } });
        const deleteAllOAuth = (await import("./token.js")).deleteAllOAuth;
        await deleteAllOAuth(req.user_id, o.app_id);
        res.sendStatus(204);
    },
);

export default router;
