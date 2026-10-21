import { Application, OAuth2Grant } from "#harmony/util";
import { HTTPError } from "#lambert-server";
import { ConnectedAccountCommonOAuthTokenResponse } from "#schemas/uncategorised";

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
export async function makeOAuthTokens(user_id: string, application: Application, scopes: string[]): Promise<ConnectedAccountCommonOAuthTokenResponse> {
    const o = OAuth2Grant.create({
        user_id,
        application,
        scopes,
    });
    o.refreshTokens();
    console.log(o);
    await o.save();
    return o.toGrant();
}
export async function refreshTokens(refresh_token: string) {
    const o = await OAuth2Grant.findOneByOrFail({
        refresh_token,
    });
    o.refreshTokens();
    await o.save();
    return o.toGrant();
}
