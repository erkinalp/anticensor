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

export interface PushNotification {
    type: string;
    receiving_user_id?: string;
    notif_type_id?: number;
    notif_instance_id?: string;
    title?: string;
    subtitle?: string;
    expand_subtitle?: boolean;
    icon_url?: string;
    silent?: boolean;
    sent_at_ms?: number;
    channel_ids?: string[];
    mention_type?: string;
    join_id?: string;
}
