import { publicCredits } from "../../lib/credits";
import { getSiteData } from "../../lib/site-data";

export function GET(): Response {
  return Response.json(publicCredits(getSiteData()));
}
