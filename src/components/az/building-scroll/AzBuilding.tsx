import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { FAMILY_HUB_URL } from "@/components/az/media";
import { BuildingScroll, type ScrollFloor, type ScrollRoom } from "./BuildingScroll";
import type { RoomId } from "../building-map/model";

const btn = "inline-flex min-h-[50px] items-center justify-center gap-2 rounded-md px-6 text-[16px] font-semibold transition-colors";

const room = (id: RoomId, name: string, text: string, photo: string, alt: string, more: { short?: string; action?: ReactNode } = {}): ScrollRoom => ({
  id, name, text, ...more,
  media: <img src={`/media/building/${photo}.jpg`} alt={alt} width={640} height={400} loading="lazy" decoding="async" />,
});
const more = (to: string, label: string) => <Link to={to} className="bscroll__link">{label}</Link>;
const hub = <a href={`${FAMILY_HUB_URL}/explore`} target="_blank" rel="noopener noreferrer" className="bscroll__link">See it at The Family Hub Landing Zone</a>;

/** Top to bottom, the way an elevator runs. */
const FLOORS: ScrollFloor[] = [
  {
    floor: "third", name: "Top of the Building", short: "Top", text: "Where the work gets done.",
    rooms: [room("hq", "A-Z Enterprises Headquarters", "The whole top level is home base for the family that owns the building and runs it.", "headquarters", "Front of 10 W. Auglaize St. with the A-Z Enterprises sign over the door", { short: "A-Z Headquarters" })],
  },
  {
    floor: "second", name: "Upstairs", text: "Offices, a studio, a store and the quiet side of The Family Hub Landing Zone.",
    rooms: [
      room("vault", "Voice Vault Recording Studio", "Studio time for your podcast, voiceover or music.", "voice-vault", "Podcast room with a black and white chevron wall, hexagon lights and desks", { short: "Voice Vault", action: more("/book-voice-vault", "Book studio time") }),
      room("store", "Elevated by Elyse", "Elyse's store. Purses, watches and gifts, hand picked.", "elyse-store", "Elevated by Elyse sign on the store door", { action: more("/shop/elevated-by-elyse", "See the store") }),
      room("sauna", "Infrared Sauna", "A private wood cabin sauna, upstairs.", "sauna", "Wood infrared sauna cabin with a glass door and blue light inside", { short: "Sauna" }),
      room("photo", "360 Photo Booth and Family Picture Room", "Step on the stage and the camera swings all the way around you.", "photo-booth", "Family picture with Santa in front of the green screen in the photo room", { short: "360 Photo Booth" }),
      room("gaming", "Controller Cove Gaming Room", "Couches, controllers and big screens.", "gaming", "Gaming room with screens and seating", { short: "Gaming Room" }),
      room("library", "Storyverse Library", "Books and a comfortable place to read them.", "library", "Children's library with shelves of books", { short: "Library" }),
      room("sensory", "Calm Cosmos Sensory Room", "Soft colors and a slower pace.", "sensory", "Sensory room with soft colored lights", { short: "Sensory Room" }),
    ],
  },
  {
    floor: "first", name: "Main Level", text: "The Family Hub Landing Zone, front door to back wall.",
    rooms: [
      room("jump", "Zero Gravity Jump Park", "Trampolines, bump balls and a foam pit under blue and pink lights.", "jump-park", "Trampolines, bump balls and a foam pit under blue and pink lights", { short: "Jump Park", action: hub }),
      room("jungle", "Jungle Gym", "A purple climbing tower with a twisting tube slide into the ball pit.", "jungle-gym", "Purple jungle gym with a tube slide over a ball pit"),
      room("villages", "The Villages", "A little town to run. Fire station, hospital, market and a road.", "villages", "Play town with a fire station, hospital and market", { short: "Villages" }),
      room("softplay", "Soft Play Room", "Climbers and soft blocks for the littlest kids.", "softplay", "Climbers and colorful soft play equipment", { short: "Soft Play" }),
      room("arcade", "Arcade Galaxy", "Lit cabinets, right beside the trampolines.", "arcade", "Row of lit arcade cabinets", { short: "Arcade" }),
      room("suitup", "Suit Up Station", "Pick a costume and step into a new story.", "suit-up", "Racks of dress up costumes"),
      room("lego", "Build Lab", "Pull up a chair and make something with Lego.", "build-lab", "Lego building room"),
      room("craft", "Chaos Craft Corner", "A place to make a mess and make something yours.", "craft", "Craft room with tables and supplies", { short: "Craft Corner" }),
      room("dino", "Dino Room", "A birthday room full of dinosaurs and green.", "dino", "Dinosaur themed party room"),
      room("neon", "Neon Glow Room", "Glow in the dark birthday parties.", "neon", "Party room under neon lights", { short: "Neon Glow" }),
    ],
  },
  {
    floor: "ground", name: "Downstairs", text: "A full gym for you, sand for the kids.",
    rooms: [
      room("gym", "Zero Gravity Fitness", "Racks, benches, machines and treadmills.", "gym", "Gym with racks, benches and weight machines along a white brick wall", { short: "Gym", action: more("/gym", "See how the gym works") }),
      room("sand", "Sand Pits", "A room full of soft play sand with diggers and buckets.", "sand", "Room filled with soft play sand and toy diggers"),
    ],
  },
];

/** The 3D building on the home page, right under the video. */
export function AzBuilding() {
  return (
    <BuildingScroll
      id="building" className="bscroll--az" label="Ride through the building in 3D" floors={FLOORS}
      intro={
        <>
          <h2>Step inside 10&nbsp;W.&nbsp;Auglaize</h2>
          <p>Keep scrolling. The building opens up and you ride it from the top down.</p>
        </>
      }
      finale={
        <>
          <h2>There is room here for you</h2>
          <p>Bring your business downtown, or bring the family and come play.</p>
          <div className="bscroll__buttons">
            <Link to="/build" className={`${btn} bg-az-gold text-az-ink hover:bg-az-goldlight`}>Build your business here <ArrowRight className="h-5 w-5" aria-hidden="true" /></Link>
            <a href={FAMILY_HUB_URL} target="_blank" rel="noopener noreferrer" className={`${btn} border-[1.5px] border-[rgba(243,237,226,0.5)] text-az-paper hover:border-az-goldlight hover:text-az-goldlight`}>The Family Hub Landing Zone <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></a>
          </div>
        </>
      }
    />
  );
}
