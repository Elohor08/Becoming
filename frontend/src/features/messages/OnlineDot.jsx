import { useOnline } from "../../lib/live";

/** The coral dot on someone's photo while they have Becoming open (Messages.html). */
export default function OnlineDot({ personId }) {
  const online = useOnline(personId);
  if (!online) return null;
  return <span role="img" aria-label="Online" className="absolute bottom-0 right-0 h-[11px] w-[11px] rounded-full border-2 border-white bg-coral" />;
}
