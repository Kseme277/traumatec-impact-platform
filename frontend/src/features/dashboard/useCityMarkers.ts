import { useEffect, useState } from "react";
import { resolveCoords } from "../events/EventsCountryMap";

export interface MapMarker {
  latLng: [number, number];
  name: string;
}

interface CityStat {
  country: string;
  city: string;
  count: number;
}

const norm = (v: string) =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Positionne chaque ville (coordonnées country-state-city) ; repli sur le pays si la ville est inconnue. */
export function useCityMarkers(byCity: CityStat[] | undefined): MapMarker[] {
  const [markers, setMarkers] = useState<MapMarker[]>([]);
  const signature = JSON.stringify(byCity ?? []);

  useEffect(() => {
    let cancelled = false;
    const rows = byCity ?? [];
    if (rows.length === 0) {
      setMarkers([]);
      return;
    }
    void Promise.all([import("country-state-city/lib/country"), import("country-state-city/lib/city")])
      .then(([{ default: Country }, { default: City }]) => {
        if (cancelled) return;
        const countries = Country.getAllCountries();
        const out: MapMarker[] = [];
        for (const row of rows) {
          const key = norm(row.country);
          const found = countries.find((c) => norm(c.name) === key || c.isoCode.toLowerCase() === key);
          let latLng: [number, number] | null = null;
          if (found) {
            const city = (City.getCitiesOfCountry(found.isoCode) ?? []).find((c) => norm(c.name) === norm(row.city));
            if (city?.latitude && city?.longitude) latLng = [Number(city.latitude), Number(city.longitude)];
          }
          latLng ??= resolveCoords(row.country);
          if (!latLng) continue;
          out.push({ latLng, name: `${row.city}, ${row.country} (${row.count})` });
        }
        setMarkers(out);
      })
      .catch(() => {
        if (!cancelled) setMarkers([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return markers;
}
