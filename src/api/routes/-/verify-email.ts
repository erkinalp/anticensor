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
const ASSETS_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "..", "assets");
const PUBLIC_ASSETS_FOLDER = path.join(ASSETS_FOLDER, "public");

import { Router, Response, Request } from "express";
import { route } from "#harmony/api";
import path from "node:path";

const router = Router({ mergeParams: true });

router.get("/", route({ deprecated: true, spacebarOnly: true, permission: null }), (req: Request, res: Response) => {
    res.set("Cache-Control", "public, max-age=21600");
    return res.sendFile(path.join(PUBLIC_ASSETS_FOLDER, "verify.html"));
});

export default router;
