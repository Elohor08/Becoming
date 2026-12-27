import Landscape from "../../components/brand/Landscape";
import { useFileUrl } from "../../services/files";

/** A journey's landscape: its uploaded cover photo when it has one, otherwise its scene. */
export default function JourneyLandscape({ coverId, ...props }) {
  const photo = useFileUrl(coverId);
  return <Landscape {...props} photo={photo ?? undefined} />;
}
