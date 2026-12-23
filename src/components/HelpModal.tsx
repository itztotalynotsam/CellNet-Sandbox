import type { ReactNode } from 'react';
import { useApp } from '../store/appStore';
import { Btn } from './ui';

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: 'Main controls',
    body: (
      <ul className="list-disc space-y-1 pl-4">
        <li><strong>Top bar</strong> — world and company, simulation date, pause/play and speed (1×, 4×, 12×, 60×, 240× simulated hours per real second), balance, subscribers, Save, Worlds, Settings, Help.</li>
        <li><strong>Left navigation</strong> — Overview, Infrastructure, Operators, Spectrum, Auctions, Network tech, Backhaul, Subscribers, Customers, Economy, Analytics, Construction. The selected panel opens next to the navigation.</li>
        <li><strong>Map</strong> — 2D / 3D switch; coverage layer selector with operator and device; Refresh recomputes coverage; legend below the map; status overlays show terrain source and grid computation time. The spectrum map toggle in the Auctions panel shows licensed MHz per operator as bubbles on both 2D and 3D maps (click a bubble to inspect the operator’s HQ).</li>
        <li><strong>Right panel</strong> — click the map to inspect a location (speed & signal calculator with operator comparison); click a site/cell marker to inspect/edit cells; click a building in 3D or at 2D zoom 15+ to view its height and place a rooftop site.</li>
        <li><strong>Bottom panel</strong> — network events feed with severity/category filters (includes AI decisions, auction announcements/results, customer market summaries, finance warnings and outages).</li>
      </ul>
    ),
  },
  {
    title: 'Quick start (MNO)',
    body: (
      <ol className="list-decimal space-y-1 pl-4">
        <li>Open <strong>Spectrum</strong> and acquire a national block (the default Slovakia world has LTE Band 3 starter spectrum) or grant an experimental license.</li>
        <li>Open <strong>Network tech</strong> and deploy the core you need (EPC for 4G/5G NSA, 5G Core for 5G SA, IMS for VoLTE/VoNR, 2G/3G cores for legacy).</li>
        <li>Open <strong>Construction</strong>, choose a site type (greenfield, rooftop, …) and click the map to place it. Use <em>Deploy cell</em> to add technologies to a site: 2G GSM, 3G UMTS, 4G LTE, 5G NR NSA or SA.</li>
        <li>Open <strong>Backhaul</strong> to check every site has a path to your core PoP; add fibre, microwave or satellite links.</li>
        <li>Open <strong>Subscribers</strong> to set tariffs, then run the simulation to earn revenue and grow subscribers. Check <strong>Economy</strong> and <strong>Analytics</strong> monthly.</li>
        <li>Click anywhere on the map to test expected speeds and compare operators at the same location.</li>
      </ol>
    ),
  },
  {
    title: 'How the simulation works (and what is simplified)',
    body: (
      <ul className="list-disc space-y-1 pl-4">
        <li><strong>Propagation</strong> — 3GPP TR 38.901 UMi/UMa/RMa, COST-231 Hata, Okumura-Hata and free-space models chosen by frequency and environment; antenna pattern, terrain profile with Fresnel/knife-edge diffraction, building footprint obstruction, deterministic shadowing, indoor penetration.</li>
        <li><strong>Throughput</strong> — SINR-based spectral efficiency capped by device modulation and MIMO layers, bandwidth, carrier aggregation (LTE CA / NR CA / EN-DC), correction for co-channel interference, cell load congestion and backhaul capacity/latency. Theoretical peak is shown separately from estimated user speed.</li>
        <li><strong>Coverage layers</strong> — computed in a Web Worker on a 64×40 grid over the current view (debounced, cached by revision); not a per-frame full-map calculation. Population coverage is estimated at each monthly close from city populations.</li>
        <li><strong>Terrain</strong> — real elevation from AWS Terrain Tiles (Terrarium, SRTM-derived) used for 2D hillshade, Cesium 3D terrain, the radio elevation grid, site ground elevation, microwave line-of-sight and Fresnel checks. Documented synthetic fallback if tiles fail.</li>
        <li><strong>Buildings</strong> — OSM footprints with persistent store (IndexedDB + world save): OSM height → levels × floor height → type estimate → procedural; manual overrides are kept forever. Simple extruded blocks, no textures.</li>
        <li><strong>Simplifications</strong> — reference incumbents are simulated with scaled nationwide demand (only sample sites are rendered); DAS is a simplified logical cell; 5G NSA is an NR carrier on an LTE anchor (EN-DC); scheduling, beam management, RRC and mobility are abstracted; no real telecom equipment is emulated.</li>
        <li><strong>Spectrum</strong> — band definitions follow 3GPP TS 45.005 / 25.101 / 36.101 / 38.101-1/2; national license data is indicative reference data, not legal records — verify with the national regulator.</li>
      </ul>
    ),
  },
  {
    title: 'Competition: AI operators, spectrum auctions & customers',
    body: (
      <ul className="list-disc space-y-1 pl-4">
        <li><strong>AI operators</strong> — every non-player MNO (reference incumbents with different personalities) evaluates its business on a staggered daily tick. Each has a configurable strategy (coverage, capacity, budget, premium, challenger), aggression, capex budget share, price sensitivity, decision interval, cash, debt and credit line. Configure them in <em>Operators → Operator finances &amp; AI strategies</em> and switch the system on/off in Settings.</li>
        <li><strong>What the AI does</strong> — through the same construction, spectrum and sharing functions as the player: builds macro/rooftop/small-cell sites where population-value coverage or capacity gaps are highest (avoiding redundant nearby sites), deploys and upgrades cells from licenses it actually holds, introduces cores, bids in auctions and buys pool spectrum, adjusts tariffs, leases sites, retires legacy cells, borrows, sells assets and — if enabled — can be declared bankrupt (network shut down, spectrum returned to the pool).</li>
        <li><strong>AI finances</strong> — AI operators pay real construction, spectrum, power, backhaul, staff, lease and interest costs. Low cash or losses stop investment; debt carries monthly interest. Creative mode only protects the player's wallet.</li>
        <li><strong>Spectrum auctions</strong> — the national regulator (simulated) announces auctions from the country spectrum pool. Lots (band, MHz, duration, reserve price, area) reserve bandwidth immediately; bidding runs in daily rounds using either a <em>simultaneous multi-round</em> or <em>ascending clock</em> format. You bid in <em>Auctions</em>; AI valuations depend on strategy, existing holdings, technology focus, core readiness and available funds (cash + credit). Unsold lots return to the pool; won lots become 20-year licenses and are required to deploy cells (validated by the deployment checker). Auctions can also include <em>non-standard frontier lots</em> (410/450/600 MHz, L-band satellite, unlicensed 5/6 GHz, 4.5–6 GHz, 26–47 GHz mmWave, 60 GHz) and <em>simulated unrealistic lots</em> (150 MHz VHF, 10/23/32 GHz microwave links, 77 GHz radar, 140/300 GHz sub-THz) that are not normally sold in the country; these do not use pool spectrum, and you can switch them off in Settings or announce a frontier-only sandbox auction in Auctions.</li>
        <li><strong>Roaming agreements</strong> — outside the EU Roam Like at Home zone you can sign <em>bilateral</em> deals (you pay outbound, earn inbound, your subscribers get a roaming perk) or <em>inbound-only</em> deals (partner visitors pay you, no outbound cost and no subscriber perk). Inbound traffic scales with your coverage and satisfaction.</li>
        <li><strong>Customers</strong> — the population is split into estimated areas (urban core, suburbs, rural districts around every city) and seven configurable segments (budget, premium, heavy data, light, rural, business, student) with different weights for coverage, speed, price, data, brand, reliability and 5G. Each monthly close, cohorts pick an operator and tariff using simulated home-area quality (coverage, speed, latency, congestion, 5G), price fit, data allowance fit, brand reputation and reliability, then satisfaction moves gradually and churn follows.</li>
        <li><strong>Traffic &amp; mobility</strong> — usage depends on segment, tariff and time of day; commute hours shift part of suburban/rural traffic to the city-centre work area (a documented simplification, not per-person routes). Demand drives hourly cell load, congestion alarms, user speeds and satisfaction, feeding back into the next monthly choice.</li>
        <li><strong>Secondary spectrum market</strong> — you can sell an active non-experimental license to the AI MNO that makes the highest fundable offer (Auctions → Secondary market). Cells on the sold band stop transmitting until another matching license is held. Spectrum leasing is not implemented.</li>
        <li><strong>Mobile app &amp; advertising</strong> — app features give retention (slower churn), acquisition (faster growth) and satisfaction boosts; downloads, active users and rating are recalculated monthly from your subscriber base, feature count and satisfaction. Campaigns charge their monthly budget each month; targeted campaigns give the full acquisition boost to one segment (other segments get 25%) and add brand points. All boosts feed the monthly customer-choice model.</li>
        <li><strong>Simplifications</strong> — customer cohorts are aggregate, not individual agents; representative customers shown in the Customers panel are fictional profiles. Population areas are estimates derived from the country city list (+88% mobile penetration). Segment weights, usage and fair prices are simulated assumptions in <code>src/data/segments.ts</code>. Spectrum data is indicative, not legal allocation records.</li>
      </ul>
    ),
  },
  {
    title: 'Data sources & fallbacks',
    body: (
      <ul className="list-disc space-y-1 pl-4">
        <li><strong>Base map</strong> — OpenFreeMap Liberty vector tiles from OpenStreetMap data. If tiles fail, the map shows a dark background with the same overlay data.</li>
        <li><strong>Terrain</strong> — AWS Terrain Tiles (elevation-tiles-prod, terrarium). Fallback: clearly labelled synthetic terrain (warned in the map status and with a toast) — never silently flat.</li>
        <li><strong>3D</strong> — CesiumJS with a custom Terrarium-based terrain provider; buildings and towers are lightweight entities. No Cesium Ion token is needed.</li>
        <li><strong>Building data</strong> — loaded progressively from rendered OSM building layers near the current 2D view (zoom ≥ 14.4); optional Overpass API query for the 3D view. Fallback is the persistent 2D-ingested building store.</li>
        <li><strong>Devices</strong> — five generic profiles (low-end, mid-range, flagship, legacy 2G, LTE IoT); expandable in <code>src/data/devices.ts</code>.</li>
      </ul>
    ),
  },
];

export default function HelpModal() {
  const openModal = useApp((s) => s.openModal);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => openModal('none')}>
      <div className="cn-scroll max-h-[88vh] w-full max-w-[680px] overflow-y-auto rounded-xl border border-slate-700 bg-[#0b1524] p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">CellNet Sandbox — help</h2>
          <Btn tone="ghost" onClick={() => openModal('none')}>✕ Close</Btn>
        </div>
        <div className="space-y-3">
          {SECTIONS.map((s) => (
            <section key={s.title} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{s.title}</h3>
              <div className="text-[11px] leading-relaxed text-slate-300">{s.body}</div>
            </section>
          ))}
          <p className="text-[10px] text-slate-500">
            CellNet Sandbox is an educational/sandbox simulator. Reference operators and spectrum data are configurable simulation entities, not claims about real companies.
          </p>
        </div>
      </div>
    </div>
  );
}
