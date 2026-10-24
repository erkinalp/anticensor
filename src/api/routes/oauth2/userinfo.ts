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
import { Config, UserSettings } from "#harmony/util";
const router = Router({ mergeParams: true });

router.get("/", route({ permission: null, oauth: { required: true, scopes: ["openid"] } }), async (req: Request, res: Response) => {
    const s = await UserSettings.getOrDefault(req.user_id);
    res.json({
        sub: req.user_id,
        ...(req.oauth!.hasGrants(["email"])
            ? {
                  email: req.user.email,
                  email_verified: req.user.verified,
              }
            : {}),
        ...(req.oauth!.hasGrants(["identify"])
            ? {
                  preferred_username: req.user.username,
                  nickname: req.user.username,
                  picture:
                      Config.get().cdn.endpointPublic +
                      (req.user.avatar ? `/avatars/${req.user_id}/${req.user.avatar}.png` : `/embed/avatars/${Number((BigInt(req.user_id) >> 22n) % 6n)}.png`),
                  locale: s.locale,
              }
            : {}),
    });
});

export default router;
