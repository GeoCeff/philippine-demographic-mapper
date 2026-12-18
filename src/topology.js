"use strict";

// Expands TopoJSON, where neighbours share one stored border, into ordinary GeoJSON features.
function topologyFeatures(topology) {
  if (topology?.type !== "Topology" || !Array.isArray(topology.arcs) || !topology.objects) throw new Error("Expected a TopoJSON topology");
  const { scale = [1, 1], translate = [0, 0] } = topology.transform || {}, delta = Boolean(topology.transform);
  const arcs = topology.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => { x = delta ? x + dx : dx; y = delta ? y + dy : dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; });
  });
  const ring = (indexes) => {
    const points = [];
    for (const index of indexes) {
      const arc = arcs[index < 0 ? ~index : index];
      if (!arc) throw new Error("TopoJSON refers to a missing border");
      const line = index < 0 ? arc.slice().reverse() : arc;
      for (let i = points.length ? 1 : 0; i < line.length; i++) points.push(line[i]);
    }
    return points;
  };
  return Object.values(topology.objects).flatMap((object) => object.geometries || [object]).map((item) => ({
    type: "Feature", properties: item.properties || {},
    geometry: item.type === "Polygon" ? { type: "Polygon", coordinates: item.arcs.map(ring) }
      : item.type === "MultiPolygon" ? { type: "MultiPolygon", coordinates: item.arcs.map((polygon) => polygon.map(ring)) } : null
  }));
}
