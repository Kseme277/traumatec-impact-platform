import { VectorMap } from "@react-jvectormap/core";
import { worldMill } from "@react-jvectormap/world";
import Card from "../../components/adminlte/Card";
import TableLoader from "../../components/common/TableLoader";

const COUNTRY_COORDS: Record<string, [number, number]> = {
  cameroon: [7.36, 12.35],
  cameroun: [7.36, 12.35],
  france: [46.23, 2.21],
  senegal: [14.5, -14.45],
  sénégal: [14.5, -14.45],
  "united states": [37.09, -95.71],
  "united kingdom": [55.38, -3.44],
  germany: [51.17, 10.45],
  allemagne: [51.17, 10.45],
  belgium: [50.5, 4.47],
  belgique: [50.5, 4.47],
  morocco: [31.79, -7.09],
  maroc: [31.79, -7.09],
  "ivory coast": [7.54, -5.55],
  "côte d'ivoire": [7.54, -5.55],
  congo: [-4.04, 21.76],
  gabon: [-0.8, 11.61],
  ghana: [7.95, -1.02],
  zimbabwe: [-19.02, 29.15],
  mali: [17.57, -3.99],
  nigeria: [9.08, 8.68],
  kenya: [-0.02, 37.91],
  tanzania: [-6.37, 34.89],
  tanzanie: [-6.37, 34.89],
  ethiopia: [9.15, 40.49],
  rwanda: [-1.94, 29.87],
  uganda: [1.37, 32.29],
  zambia: [-13.13, 27.85],
  togo: [8.62, 0.82],
  benin: [9.31, 2.32],
  bénin: [9.31, 2.32],
  guinea: [9.95, -9.7],
  guinée: [9.95, -9.7],
  chad: [15.45, 18.73],
  tchad: [15.45, 18.73],
};

export function resolveCoords(country: string): [number, number] | null {
  const key = country.trim().toLowerCase();
  return COUNTRY_COORDS[key] ?? null;
}

interface EventsCountryMapProps {
  byCountry: Record<string, number>;
  isLoading?: boolean;
}

export default function EventsCountryMap({ byCountry, isLoading = false }: EventsCountryMapProps) {
  const markers = Object.entries(byCountry)
    .map(([country, count]) => {
      const latLng = resolveCoords(country);
      if (!latLng) return null;
      return {
        latLng,
        name: `${country} (${count})`,
        style: { fill: "#487a91", borderWidth: 1, borderColor: "white" },
      };
    })
    .filter(Boolean) as Array<{ latLng: [number, number]; name: string; style: object }>;

  return (
    <Card title="Événements par pays">
      <p className="text-muted small">Carte des implantations Traumatec</p>
      {isLoading ? (
        <TableLoader message="Chargement de la carte…" />
      ) : markers.length === 0 ? (
        <p className="py-5 text-center text-muted mb-0">
          Aucun pays renseigné sur les événements.
        </p>
      ) : (
        <div style={{ height: 320, width: "100%" }}>
          <VectorMap
            map={worldMill}
            backgroundColor="transparent"
            markersSelectable={false}
            zoomOnScroll={false}
            zoomMax={8}
            zoomMin={1}
            markers={markers}
            regionStyle={{
              initial: {
                fill: "#D0D5DD",
                fillOpacity: 1,
                stroke: "none",
              },
              hover: { fillOpacity: 0.8, fill: "#487a91" },
            }}
            markerStyle={{
              initial: { fill: "#487a91", r: 5 } as Record<string, string | number>,
            }}
          />
        </div>
      )}
    </Card>
  );
}
