import { useState } from "react";
import {
  Upload,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Star,
  Heart,
  ArrowUp,
  Share2,
  RefreshCw,
  Shield,
  Truck,
  Sparkles,
  CircleDot,
  Car,
} from "lucide-react";
import img1 from "@/imports/847070f3-4998-4766-af56-0ac8e6e60096.jpg";
import img2 from "@/imports/d05c68e6-92ca-4a9a-9b72-1d9fdb03c693.jpg";

type Screen = "landing" | "upload" | "selectTruck" | "chooseRims" | "seeIt" | "garage";

const RIMS = [
  { id: 1, brand: "FUEL OFF-ROAD", name: "D538 MAVERICK", size: "20x12", offset: "-44mm", price: 424, img: img1 },
  { id: 2, brand: "AMERICAN FORCE", name: "XORO GRENADE", size: "22x12", offset: "-44mm", price: 587, img: img2 },
  { id: 3, brand: "DRT OFF-ROAD", name: "DRT7 VAPOR", size: "20x12", offset: "-44mm", price: 347, img: img1 },
  { id: 4, brand: "FUEL OFF-ROAD", name: "ASSAULT D576", size: "20x9", offset: "+18mm", price: 289, img: img2 },
];

const PRICES = [
  { store: "amazon", label: "Amazon", price: 424, shipping: "Free Shipping", badge: "Best Price", color: "#FF9900" },
  { store: "ebay", label: "eBay", price: 438.99, shipping: "Free Shipping", color: "#E53238" },
  { store: "ffsets", label: "1010Tires", price: 454.0, shipping: "Free Shipping", color: "#00B4E5" },
  { store: "tirerack", label: "Tire Rack", price: 459.0, shipping: "Free Shipping", color: "#D72828" },
  { store: "realtruck", label: "RealTruck", price: 472.99, shipping: "+ $12.95 Shipping", color: "#E8A000" },
];

const GARAGE = [
  { year: 2018, make: "Ford", model: "F-250 Super Duty", trim: "Crew Cab", rim: "D538 MAVERICK", img: img1 },
  { year: 2019, make: "Chevrolet", model: "Silverado 2500", trim: "", rim: "AMERICAN FORCE BLACK SS", img: img2 },
];

export default function App() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [selectedRim, setSelectedRim] = useState(RIMS[0]);
  const [expanded, setExpanded] = useState(false);
  const [liked, setLiked] = useState(false);
  const [filter, setFilter] = useState("All");

  const nav = (s: Screen) => setScreen(s);

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center"
      style={{ background: "#0a0a0a", fontFamily: "'Inter', sans-serif" }}
    >
      {/* Phone frame */}
      <div
        className="relative flex overflow-hidden"
        style={{
          width: 390,
          height: 844,
          borderRadius: 44,
          background: "#111",
          boxShadow: "0 0 0 2px #2a2a2a, 0 40px 120px rgba(0,0,0,0.9)",
        }}
      >
        {/* Left sidebar nav */}
        <div
          className="flex flex-col items-center py-8 gap-8 shrink-0"
          style={{ width: 56, background: "#111", borderRight: "1px solid #1e1e1e" }}
        >
          <button
            onClick={() => nav("upload")}
            className="flex flex-col items-center gap-1"
            style={{ color: screen === "upload" ? "#d4f54d" : "#555" }}
          >
            <Upload size={18} />
            <span style={{ fontSize: 8, letterSpacing: 0.5 }}>UPLOAD</span>
          </button>
          <button
            onClick={() => nav("selectTruck")}
            className="flex flex-col items-center gap-1"
            style={{ color: screen === "selectTruck" ? "#d4f54d" : "#555" }}
          >
            <Truck size={18} />
            <span style={{ fontSize: 8, letterSpacing: 0.5 }}>SELECT</span>
          </button>
          <button
            onClick={() => nav("chooseRims")}
            className="flex flex-col items-center gap-1"
            style={{ color: screen === "chooseRims" ? "#d4f54d" : "#555" }}
          >
            <CircleDot size={18} />
            <span style={{ fontSize: 8, letterSpacing: 0.5 }}>CHOOSE</span>
          </button>
          <button
            onClick={() => nav("seeIt")}
            className="flex flex-col items-center gap-1"
            style={{ color: screen === "seeIt" ? "#d4f54d" : "#555" }}
          >
            <Sparkles size={18} />
            <span style={{ fontSize: 8, letterSpacing: 0.5 }}>SEE IT</span>
          </button>
          <div className="flex-1" />
          <button
            onClick={() => nav("garage")}
            className="flex flex-col items-center gap-1"
            style={{ color: screen === "garage" ? "#d4f54d" : "#555" }}
          >
            <Car size={18} />
            <span style={{ fontSize: 8, letterSpacing: 0.5 }}>GARAGE</span>
          </button>
        </div>

        {/* Screen content */}
        <div className="flex-1 overflow-hidden relative">
          {screen === "landing" && <LandingScreen nav={nav} />}
          {screen === "upload" && <UploadScreen nav={nav} />}
          {screen === "selectTruck" && <SelectTruckScreen nav={nav} />}
          {screen === "chooseRims" && (
            <ChooseRimsScreen
              nav={nav}
              rims={RIMS}
              selected={selectedRim}
              onSelect={setSelectedRim}
              filter={filter}
              setFilter={setFilter}
            />
          )}
          {screen === "seeIt" && (
            <SeeItScreen
              nav={nav}
              rim={selectedRim}
              prices={PRICES}
              expanded={expanded}
              setExpanded={setExpanded}
              liked={liked}
              setLiked={setLiked}
            />
          )}
          {screen === "garage" && <GarageScreen nav={nav} garage={GARAGE} />}
        </div>
      </div>
    </div>
  );
}

/* ─────────────── LANDING ─────────────── */
function LandingScreen({ nav }: { nav: (s: Screen) => void }) {
  return (
    <div className="h-full flex flex-col relative overflow-hidden">
      <img src={img2} alt="Truck" className="absolute inset-0 w-full h-full object-cover opacity-40" />
      <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, transparent 30%, #0e0e0e 90%)" }} />
      <div className="relative flex-1 flex flex-col justify-end px-6 pb-12">
        <div className="mb-2" style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 64, lineHeight: 1, letterSpacing: 2, color: "#fff" }}>
          ROLLING<br />COAL
        </div>
        <p className="text-sm mb-8" style={{ color: "#aaa" }}>
          See the wheels.<br />Live the dream.
        </p>
        <button
          onClick={() => nav("upload")}
          className="w-full py-4 rounded-lg font-semibold text-sm tracking-widest uppercase mb-3"
          style={{ background: "#d4f54d", color: "#0e0e0e" }}
        >
          GET STARTED
        </button>
        <button
          className="w-full py-4 rounded-lg font-semibold text-sm tracking-widest uppercase"
          style={{ background: "transparent", color: "#fff", border: "1px solid #333" }}
        >
          SIGN IN
        </button>
      </div>
    </div>
  );
}

/* ─────────────── UPLOAD ─────────────── */
function UploadScreen({ nav }: { nav: (s: Screen) => void }) {
  return (
    <div className="h-full flex flex-col px-5 pt-6 pb-8" style={{ color: "#f0f0f0" }}>
      <StepHeader step="1" title="Upload Your Truck" subtitle="Upload a clear photo of your truck from the side." />
      <div className="flex-1 flex flex-col gap-4 mt-6">
        <div
          className="flex-1 rounded-2xl flex flex-col items-center justify-center gap-3 cursor-pointer"
          style={{ border: "2px dashed #333", background: "#161616" }}
        >
          <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: "#222" }}>
            <Upload size={22} style={{ color: "#d4f54d" }} />
          </div>
          <p className="text-sm font-medium">UPLOAD PHOTO</p>
          <p className="text-xs" style={{ color: "#666" }}>TIPS FOR BEST RESULTS</p>
        </div>
        <div className="rounded-xl overflow-hidden" style={{ height: 160 }}>
          <img src={img1} alt="Example truck" className="w-full h-full object-cover opacity-60" />
        </div>
      </div>
      <NavButtons onNext={() => nav("selectTruck")} />
    </div>
  );
}

/* ─────────────── SELECT TRUCK ─────────────── */
function SelectTruckScreen({ nav }: { nav: (s: Screen) => void }) {
  const [year, setYear] = useState("2018");
  const [make, setMake] = useState("Ford");
  const [model, setModel] = useState("F-250 Super Duty");
  const [trim, setTrim] = useState("Crew Cab");

  return (
    <div className="h-full flex flex-col px-5 pt-6 pb-8" style={{ color: "#f0f0f0" }}>
      <StepHeader step="2" title="Select Your Truck" subtitle="Choose your truck's make, model and year." />
      <div className="flex-1 mt-6 flex flex-col gap-4">
        <div className="rounded-xl overflow-hidden" style={{ height: 140 }}>
          <img src={img1} alt="Selected truck" className="w-full h-full object-cover" />
        </div>
        <div className="rounded-xl p-4" style={{ background: "#1a1a1a" }}>
          <p className="text-xs mb-1" style={{ color: "#888" }}>Year</p>
          <SelectRow value={year} options={["2016","2017","2018","2019","2020","2021","2022"]} onChange={setYear} />
        </div>
        <div className="rounded-xl p-4" style={{ background: "#1a1a1a" }}>
          <p className="text-xs mb-1" style={{ color: "#888" }}>Make</p>
          <SelectRow value={make} options={["Ford","Chevrolet","GMC","Ram","Toyota"]} onChange={setMake} />
        </div>
        <div className="rounded-xl p-4" style={{ background: "#1a1a1a" }}>
          <p className="text-xs mb-1" style={{ color: "#888" }}>Model</p>
          <SelectRow value={model} options={["F-150","F-250 Super Duty","F-350","Silverado 1500","Silverado 2500"]} onChange={setModel} />
        </div>
        <div className="rounded-xl p-4" style={{ background: "#1a1a1a" }}>
          <p className="text-xs mb-1" style={{ color: "#888" }}>Trim</p>
          <SelectRow value={trim} options={["Regular Cab","Super Cab","Crew Cab"]} onChange={setTrim} />
        </div>
        <div className="rounded-xl p-4 flex items-center gap-3" style={{ background: "#1e1e1e", border: "1px solid #2a2a2a" }}>
          <div>
            <p className="font-semibold">{year} {make} {model}</p>
            <p className="text-xs" style={{ color: "#888" }}>{trim}</p>
          </div>
        </div>
      </div>
      <NavButtons onBack={() => nav("upload")} onNext={() => nav("chooseRims")} />
    </div>
  );
}

function SelectRow({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full appearance-none font-medium text-sm pr-6 bg-transparent outline-none"
        style={{ color: "#f0f0f0" }}
      >
        {options.map((o) => <option key={o} value={o} style={{ background: "#1a1a1a" }}>{o}</option>)}
      </select>
      <ChevronDown size={14} className="absolute right-0 top-1" style={{ color: "#666", pointerEvents: "none" }} />
    </div>
  );
}

/* ─────────────── CHOOSE RIMS ─────────────── */
function ChooseRimsScreen({
  nav, rims, selected, onSelect, filter, setFilter,
}: {
  nav: (s: Screen) => void;
  rims: typeof RIMS;
  selected: typeof RIMS[0];
  onSelect: (r: typeof RIMS[0]) => void;
  filter: string;
  setFilter: (v: string) => void;
}) {
  const filters = ["All", "20\"", "22\"", "Matte"];
  return (
    <div className="h-full flex flex-col pt-6 pb-8" style={{ color: "#f0f0f0" }}>
      <div className="px-5">
        <StepHeader step="3" title="Choose Your Rims" subtitle="All the selected rims are a perfect fit for your truck." />
      </div>
      <div className="flex gap-2 px-5 mt-4 mb-3">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className="px-3 py-1 rounded-full text-xs font-medium"
            style={{
              background: filter === f ? "#d4f54d" : "#222",
              color: filter === f ? "#0e0e0e" : "#aaa",
            }}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-5 flex flex-col gap-3">
        {rims.map((rim) => (
          <button
            key={rim.id}
            onClick={() => onSelect(rim)}
            className="flex items-center gap-3 rounded-xl p-3 text-left"
            style={{
              background: selected.id === rim.id ? "#1e2a10" : "#1a1a1a",
              border: `1px solid ${selected.id === rim.id ? "#d4f54d44" : "#252525"}`,
            }}
          >
            <img src={rim.img} alt={rim.name} className="rounded-lg object-cover shrink-0" style={{ width: 64, height: 64 }} />
            <div className="flex-1 min-w-0">
              <p className="text-xs" style={{ color: "#888" }}>{rim.brand}</p>
              <p className="font-semibold text-sm">{rim.name}</p>
              <p className="text-xs" style={{ color: "#666" }}>{rim.size} · {rim.offset}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-bold text-sm">${rim.price}</p>
              <p className="text-xs" style={{ color: "#888" }}>/ ea</p>
            </div>
            {selected.id === rim.id && (
              <div className="w-2 h-2 rounded-full shrink-0" style={{ background: "#d4f54d" }} />
            )}
          </button>
        ))}
      </div>
      <div className="px-5 mt-3">
        <NavButtons onBack={() => nav("selectTruck")} onNext={() => nav("seeIt")} />
      </div>
    </div>
  );
}

/* ─────────────── SEE IT ─────────────── */
function SeeItScreen({
  nav, rim, prices, expanded, setExpanded, liked, setLiked,
}: {
  nav: (s: Screen) => void;
  rim: typeof RIMS[0];
  prices: typeof PRICES;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  liked: boolean;
  setLiked: (v: boolean) => void;
}) {
  return (
    <div className="h-full flex flex-col" style={{ color: "#f0f0f0" }}>
      {/* Hero truck image */}
      <div className="relative" style={{ height: 200 }}>
        <img src={rim.img} alt="AI preview" className="w-full h-full object-cover" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, transparent 40%, #111 100%)" }} />
        <div className="absolute top-4 right-4 flex flex-col gap-2">
          <button
            onClick={() => setLiked(!liked)}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: "#ffffff20" }}
          >
            <Heart size={14} fill={liked ? "#ff4455" : "none"} color={liked ? "#ff4455" : "#fff"} />
          </button>
          <button className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#ffffff20" }}>
            <ArrowUp size={14} color="#fff" />
          </button>
        </div>
        <div className="absolute top-3 left-4">
          <span className="text-xs px-2 py-1 rounded" style={{ background: "#d4f54d22", color: "#d4f54d", border: "1px solid #d4f54d44" }}>
            AI Previewed
          </span>
        </div>
        <div className="absolute bottom-3 left-4">
          <p className="text-xs" style={{ color: "#aaa" }}>{rim.brand}</p>
          <p className="font-bold text-base">{rim.name}</p>
          <p className="text-xs" style={{ color: "#888" }}>{rim.size} · {rim.offset}</p>
        </div>
      </div>

      {/* Info badges */}
      <div className="flex gap-2 px-4 pt-3 pb-2">
        <Badge icon={<CircleDot size={12} />} label="Perfect Fit" />
        <Badge icon={<Sparkles size={12} />} label="AI Previewed" />
        <Badge icon={<Truck size={12} />} label="Truck Approved" accent />
      </div>

      {/* Stars */}
      <div className="px-4 flex items-center gap-1 pb-2">
        {[...Array(5)].map((_, i) => (
          <Star key={i} size={11} fill={i < 4 ? "#d4f54d" : "none"} color={i < 4 ? "#d4f54d" : "#555"} />
        ))}
        <span className="text-xs ml-1" style={{ color: "#888" }}>(129)</span>
        <span className="text-xs ml-2" style={{ color: "#d4f54d" }}>Popular choice</span>
      </div>

      {/* Shop section */}
      <div className="px-4 pb-2">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold tracking-wider" style={{ color: "#aaa" }}>SHOP THIS RIM — BEST PRICES</p>
          <button onClick={() => nav("chooseRims")} className="text-xs" style={{ color: "#d4f54d" }}>CHANGE RIM</button>
        </div>
        <div className="flex items-center gap-2 mb-3">
          <RefreshCw size={10} style={{ color: "#666" }} />
          <span className="text-xs" style={{ color: "#666" }}>Prices updated just now</span>
        </div>
      </div>

      {/* Price rows */}
      <div className="flex-1 overflow-y-auto px-4 flex flex-col gap-2">
        {prices.map((p) => (
          <div
            key={p.store}
            className="flex items-center gap-3 rounded-xl px-3 py-3"
            style={{ background: "#1a1a1a" }}
          >
            <div
              className="w-16 h-8 rounded flex items-center justify-center text-xs font-bold shrink-0"
              style={{ background: "#0e0e0e", color: p.color, letterSpacing: 0.5 }}
            >
              {p.label.toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm">${p.price.toFixed(2)}</p>
              <p className="text-xs" style={{ color: "#666" }}>{p.shipping}</p>
            </div>
            {p.badge && (
              <span className="text-xs px-2 py-0.5 rounded-full font-semibold shrink-0" style={{ background: "#d4f54d", color: "#0e0e0e" }}>
                Best Price
              </span>
            )}
            {expanded && (
              <button className="text-xs px-3 py-1.5 rounded-lg shrink-0" style={{ background: "#252525", color: "#fff" }}>
                VIEW ON {p.label.toUpperCase()}
              </button>
            )}
            {!expanded && <ChevronDown size={14} style={{ color: "#555", shrink: 0 }} />}
          </div>
        ))}
      </div>

      {/* Bottom actions */}
      <div className="px-4 pt-3 pb-5 flex gap-3">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex-1 py-3 rounded-xl text-xs font-semibold tracking-wider uppercase"
          style={{ background: "#252525", color: "#f0f0f0" }}
        >
          {expanded ? "COLLAPSE" : "VIEW DETAILS"}
        </button>
        <button
          onClick={() => nav("garage")}
          className="flex-1 py-3 rounded-xl text-xs font-semibold tracking-wider uppercase"
          style={{ background: "#d4f54d", color: "#0e0e0e" }}
        >
          SAVE TO GARAGE
        </button>
      </div>
    </div>
  );
}

function Badge({ icon, label, accent }: { icon: React.ReactNode; label: string; accent?: boolean }) {
  return (
    <div
      className="flex items-center gap-1 px-2 py-1 rounded-full text-xs"
      style={{
        background: accent ? "#d4f54d22" : "#1e1e1e",
        color: accent ? "#d4f54d" : "#aaa",
        border: `1px solid ${accent ? "#d4f54d33" : "#252525"}`,
      }}
    >
      {icon}
      <span>{label}</span>
    </div>
  );
}

/* ─────────────── GARAGE ─────────────── */
function GarageScreen({ nav, garage }: { nav: (s: Screen) => void; garage: typeof GARAGE }) {
  return (
    <div className="h-full flex flex-col px-5 pt-6 pb-8" style={{ color: "#f0f0f0" }}>
      <div className="flex items-center justify-between mb-5">
        <h1 className="font-bold text-xl">MY GARAGE</h1>
        <button
          onClick={() => nav("upload")}
          className="w-8 h-8 rounded-full flex items-center justify-center"
          style={{ background: "#d4f54d22", color: "#d4f54d" }}
        >
          +
        </button>
      </div>
      <div className="flex-1 overflow-y-auto flex flex-col gap-4">
        {garage.map((g, i) => (
          <div key={i} className="rounded-2xl overflow-hidden" style={{ background: "#1a1a1a" }}>
            <div className="relative" style={{ height: 140 }}>
              <img src={g.img} alt={g.model} className="w-full h-full object-cover" />
              <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, transparent 50%, #1a1a1a 100%)" }} />
              <div className="absolute bottom-3 left-4">
                <p className="font-bold text-sm">{g.year} {g.make} {g.model}</p>
                {g.trim && <p className="text-xs" style={{ color: "#aaa" }}>{g.trim}</p>}
              </div>
            </div>
            <div className="p-3 flex items-center justify-between">
              <div>
                <p className="text-xs" style={{ color: "#888" }}>Rim</p>
                <p className="text-sm font-medium">{g.rim}</p>
              </div>
              <div className="flex gap-2">
                <button className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "#252525", color: "#fff" }}>
                  VIEW DETAILS
                </button>
                <button className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "#d4f54d22", color: "#d4f54d" }}>
                  SHARE
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─────────────── SHARED ─────────────── */
function StepHeader({ step, title, subtitle }: { step: string; title: string; subtitle: string }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-widest mb-1" style={{ color: "#555" }}>
        STEP {step} OF 4
      </p>
      <h2 className="font-bold text-xl mb-1">{title}</h2>
      <p className="text-xs" style={{ color: "#888" }}>{subtitle}</p>
    </div>
  );
}

function NavButtons({ onBack, onNext }: { onBack?: () => void; onNext?: () => void }) {
  return (
    <div className="flex gap-3 mt-4">
      {onBack && (
        <button
          onClick={onBack}
          className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: "#1e1e1e", color: "#888" }}
        >
          <ChevronLeft size={20} />
        </button>
      )}
      {onNext && (
        <button
          onClick={onNext}
          className="flex-1 h-12 rounded-xl font-semibold text-sm tracking-widest uppercase flex items-center justify-center gap-2"
          style={{ background: "#d4f54d", color: "#0e0e0e" }}
        >
          NEXT <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
