import type { GameId } from "./game-config";
import { ROS_BASE_URL } from "./site-config";

export const REMOTE_GAME_ICONS: Readonly<Partial<Record<GameId, string>>> = {
  vividstasis: `${ROS_BASE_URL}/objects/0ce85bcd003a901c87971efaecf2abb9316dba14ddaceff2cd402fe671373f0a/png`,
};
