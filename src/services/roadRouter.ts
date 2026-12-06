import rawRoadGraph from '../data/geo/sriLankaRoadGraph.json';
import { haversineKm } from '../data/geography';

interface CompactRoadGraph {
  /** Nodes as [lat, lng] tuples */
  n: Array<[number, number]>;
  /** Edges as [u, v, distKm, kindCode, intermediatePts] */
  e: Array<[number, number, number, number, Array<[number, number]>]>;
}

interface AdjEdge {
  to: number;
  distKm: number;
  kind: number;
  pts: Array<[number, number]>;
}

export interface RoadPathResult {
  /** Total road distance along road network + short school access connectors (km) */
  roadKm: number;
  /** Pure highway/road network distance between snapped junctions (km) */
  networkKm: number;
  /** Access connector distance from endpoints to nearest road junctions (km) */
  accessKm: number;
  /** Straight-line aerial Haversine distance for reference (km) */
  aerialKm: number;
  /** Road-class-weighted drive duration (minutes) */
  minutes: number;
  /** Polyline coordinates [lat, lng] following the road network */
  polyline: Array<[number, number]>;
}

// Road speeds (km/h) by OSM class: 0=expressway, 1=trunk (A), 2=primary, 3=secondary
const SPEED_BY_KIND = [78, 50, 40, 32] as const;

const GRAPH = rawRoadGraph as unknown as CompactRoadGraph;
const NODES = GRAPH.n;
const ADJ: AdjEdge[][] = (() => {
  const out: AdjEdge[][] = Array.from({ length: NODES.length }, () => []);
  for (const [u, v, distKm, kind, pts] of GRAPH.e) {
    out[u].push({ to: v, distKm, kind, pts });
    out[v].push({ to: u, distKm, kind, pts: [...pts].reverse() });
  }
  return out;
})();

const PATH_CACHE = new Map<string, RoadPathResult>();

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function findNearestRoadNode(lat: number, lng: number): { node: number; snapKm: number } {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < NODES.length; i++) {
    const [nLat, nLng] = NODES[i];
    // Quick bounding-box prefilter before trig
    const dLat = Math.abs(nLat - lat);
    const dLng = Math.abs(nLng - lng);
    if (dLat > 0.35 || dLng > 0.35) continue;
    const d = haversineKm(lat, lng, nLat, nLng);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // Full fallback scan if point is far from any road node
  if (bestD === Infinity) {
    for (let i = 0; i < NODES.length; i++) {
      const d = haversineKm(lat, lng, NODES[i][0], NODES[i][1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { node: best, snapKm: bestD };
}

class MinHeap {
  private data: Array<{ f: number; g: number; node: number }> = [];

  get size(): number {
    return this.data.length;
  }

  push(item: { f: number; g: number; node: number }) {
    const d = this.data;
    d.push(item);
    let idx = d.length - 1;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (d[p].f <= d[idx].f) break;
      [d[p], d[idx]] = [d[idx], d[p]];
      idx = p;
    }
  }

  pop(): { f: number; g: number; node: number } | undefined {
    const d = this.data;
    if (d.length === 0) return undefined;
    const top = d[0];
    const last = d.pop()!;
    if (d.length > 0) {
      d[0] = last;
      let idx = 0;
      const len = d.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && d[left].f < d[smallest].f) smallest = left;
        if (right < len && d[right].f < d[smallest].f) smallest = right;
        if (smallest === idx) break;
        [d[idx], d[smallest]] = [d[smallest], d[idx]];
        idx = smallest;
      }
    }
    return top;
  }
}

/**
 * Computes the shortest path along Sri Lanka's bundled OSM road network (expressways, A-roads, primary & secondary roads)
 * using A* search with exact geometric polyline lengths.
 */
export function findShortestRoadPath(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): RoadPathResult {
  const key = `${round4(lat1)},${round4(lng1)}|${round4(lat2)},${round4(lng2)}`;
  const cached = PATH_CACHE.get(key);
  if (cached) return cached;

  const aerialKm = Math.round(haversineKm(lat1, lng1, lat2, lng2) * 10) / 10;

  if (Math.abs(lat1 - lat2) < 0.0005 && Math.abs(lng1 - lng2) < 0.0005) {
    const zero: RoadPathResult = {
      roadKm: 0,
      networkKm: 0,
      accessKm: 0,
      aerialKm: 0,
      minutes: 0,
      polyline: [
        [lat1, lng1],
        [lat2, lng2],
      ],
    };
    PATH_CACHE.set(key, zero);
    return zero;
  }

  const start = findNearestRoadNode(lat1, lng1);
  const target = findNearestRoadNode(lat2, lng2);
  const [tLat, tLng] = NODES[target.node];

  const gScore = new Float64Array(NODES.length).fill(Infinity);
  const prevNode = new Int32Array(NODES.length).fill(-1);
  const prevEdgeKind = new Int8Array(NODES.length).fill(3);
  const prevEdgeDist = new Float64Array(NODES.length);
  const prevEdgePts = new Map<number, Array<[number, number]>>();

  gScore[start.node] = 0;
  const heap = new MinHeap();
  heap.push({
    f: haversineKm(NODES[start.node][0], NODES[start.node][1], tLat, tLng),
    g: 0,
    node: start.node,
  });

  let found = false;
  while (heap.size > 0) {
    const cur = heap.pop()!;
    if (cur.node === target.node) {
      found = true;
      break;
    }
    if (cur.g > gScore[cur.node]) continue;

    for (const edge of ADJ[cur.node]) {
      const ng = cur.g + edge.distKm;
      if (ng < gScore[edge.to]) {
        gScore[edge.to] = ng;
        prevNode[edge.to] = cur.node;
        prevEdgeKind[edge.to] = edge.kind;
        prevEdgeDist[edge.to] = edge.distKm;
        prevEdgePts.set(edge.to, edge.pts);
        const [vLat, vLng] = NODES[edge.to];
        const h = haversineKm(vLat, vLng, tLat, tLng);
        heap.push({ f: ng + h, g: ng, node: edge.to });
      }
    }
  }

  let res: RoadPathResult;
  if (!found) {
    // Disconnected edge fallback (should not happen on connected graph)
    const fallbackRoad = Math.round(aerialKm * 1.32 * 10) / 10;
    res = {
      roadKm: fallbackRoad,
      networkKm: fallbackRoad,
      accessKm: 0,
      aerialKm,
      minutes: Math.round((fallbackRoad / 40) * 60),
      polyline: [
        [lat1, lng1],
        [lat2, lng2],
      ],
    };
  } else {
    // Reconstruct path & road polyline
    const nodeSeq: number[] = [];
    let cur = target.node;
    let roadMinutes = ((start.snapKm + target.snapKm) / 30) * 60;
    while (cur !== -1) {
      nodeSeq.push(cur);
      if (cur !== start.node) {
        const speed = SPEED_BY_KIND[prevEdgeKind[cur]] ?? 35;
        roadMinutes += (prevEdgeDist[cur] / speed) * 60;
      }
      cur = prevNode[cur];
    }
    nodeSeq.reverse();

    const polyline: Array<[number, number]> = [[lat1, lng1]];
    for (let i = 0; i < nodeSeq.length; i++) {
      const nId = nodeSeq[i];
      if (i > 0) {
        const interPts = prevEdgePts.get(nId);
        if (interPts && interPts.length > 0) {
          for (const p of interPts) polyline.push(p);
        }
      }
      polyline.push(NODES[nId]);
    }
    polyline.push([lat2, lng2]);

    const networkKm = Math.round(gScore[target.node] * 10) / 10;
    const accessKm = Math.round((start.snapKm + target.snapKm) * 10) / 10;
    const roadKm = Math.round((gScore[target.node] + start.snapKm + target.snapKm) * 10) / 10;

    res = {
      roadKm,
      networkKm,
      accessKm,
      aerialKm,
      minutes: Math.max(1, Math.round(roadMinutes)),
      polyline,
    };
  }

  if (PATH_CACHE.size > 4000) PATH_CACHE.clear();
  PATH_CACHE.set(key, res);
  return res;
}
