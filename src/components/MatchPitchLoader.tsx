import MatchPitch from "@/components/MatchPitch";
import { teamColor } from "@/lib/teamColors";

// Reads the clubs' colours inside the report's Suspense, so the page never waits for them.
export default async function MatchPitchLoader(props: { eventId: number; homeName: string; awayName: string }) {
  const [homeColor, awayColor] = await Promise.all([teamColor(props.homeName), teamColor(props.awayName)]);
  return <MatchPitch {...props} homeColor={homeColor} awayColor={awayColor} />;
}
