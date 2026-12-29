import { useEffect, useMemo, useState } from "react";
import Country from "country-state-city/lib/country";
import Label from "./Label";
import Select from "./Select";
import Input from "./input/InputField";
import { useTranslation } from "../../i18n/useTranslation";
import { TIP_GEO_REGIONS } from "../../features/events/tipRegions";

interface GeoLocationSelectProps {
  country: string;
  region: string;
  city: string;
  onChange: (values: { country: string; region: string; city: string }) => void;
  disabled?: boolean;
}

export default function GeoLocationSelect({
  country,
  region,
  city,
  onChange,
  disabled = false,
}: GeoLocationSelectProps) {
  const { t } = useTranslation();
  const [countryCode, setCountryCode] = useState("");

  const countries = useMemo(
    () => Country.getAllCountries().map((c) => ({ value: c.isoCode, label: c.name })),
    [],
  );

  const regionOptions = useMemo(
    () => [
      { value: "", label: "—" },
      ...TIP_GEO_REGIONS.map((name) => ({ value: name, label: name })),
      ...(region && !TIP_GEO_REGIONS.includes(region as (typeof TIP_GEO_REGIONS)[number])
        ? [{ value: region, label: region }]
        : []),
    ],
    [region],
  );

  useEffect(() => {
    if (!country) {
      setCountryCode("");
      return;
    }
    const match = Country.getAllCountries().find(
      (c) => c.name.toLowerCase() === country.toLowerCase() || c.isoCode === country,
    );
    setCountryCode(match?.isoCode ?? "");
  }, [country]);

  // La base des villes (~8 Mo) n'est chargée qu'à la sélection d'un pays.
  const [cities, setCities] = useState<{ value: string; label: string }[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);

  useEffect(() => {
    if (!countryCode) {
      setCities([]);
      return;
    }
    let cancelled = false;
    setCitiesLoading(true);
    void import("country-state-city/lib/city")
      .then(({ default: City }) => {
        if (cancelled) return;
        const list = City.getCitiesOfCountry(countryCode) ?? [];
        const names = [...new Set(list.map((c) => c.name))].sort((a, b) =>
          a.localeCompare(b, "fr"),
        );
        setCities(names.map((name) => ({ value: name, label: name })));
      })
      .catch(() => {
        if (!cancelled) setCities([]);
      })
      .finally(() => {
        if (!cancelled) setCitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  const cityOptions = useMemo(() => {
    const base = [{ value: "", label: "—" }, ...cities];
    if (city && !cities.some((c) => c.value === city)) {
      return [{ value: "", label: "—" }, { value: city, label: city }, ...cities];
    }
    return base;
  }, [cities, city]);

  const useCityInput = Boolean(countryCode && !citiesLoading && cities.length === 0);

  return (
    <div className="row">
      <div className="col-sm-4 form-group">
        <Label>{t("events.country")}</Label>
        <Select
          options={[{ value: "", label: "—" }, ...countries]}
          value={countryCode}
          onChange={(iso) => {
            const c = Country.getCountryByCode(iso);
            setCountryCode(iso);
            onChange({ country: c?.name ?? "", region, city: "" });
          }}
          disabled={disabled}
        />
      </div>
      <div className="col-sm-4 form-group">
        <Label>{t("events.region")}</Label>
        <Select
          options={regionOptions}
          value={region}
          onChange={(value) => onChange({ country, region: value, city })}
          disabled={disabled}
        />
        <p className="form-text text-muted small mb-0">
          {t("events.regionHint")}
        </p>
      </div>
      <div className="col-sm-4 form-group">
        <Label>{t("events.city")}</Label>
        {useCityInput ? (
          <Input
            value={city}
            placeholder={t("events.cityPlaceholder")}
            onChange={(e) => onChange({ country, region, city: e.target.value })}
            disabled={disabled || !countryCode}
          />
        ) : (
          <Select
            options={cityOptions}
            value={city}
            onChange={(name) => onChange({ country, region, city: name })}
            disabled={disabled || !countryCode || citiesLoading}
          />
        )}
      </div>
    </div>
  );
}
