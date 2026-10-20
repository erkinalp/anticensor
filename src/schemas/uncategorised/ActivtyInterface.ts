import { PublicActivity, Status } from "#harmony/util";

export interface ActivitySchema {
    afk?: boolean;
    status: Status;
    activities?: PublicActivity[];
    since?: number; // unix time (in milliseconds) of when the client went idle, or null if the client is not idle
}
