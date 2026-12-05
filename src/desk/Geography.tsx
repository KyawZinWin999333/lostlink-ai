import malaysia from "../../shared/malaysia.json";
import { label, type T } from "./types";
export function StateOptions({ t }: { t: T }) {
  return (
    <>
      {Object.entries(malaysia).map(([group, options]) => (
        <optgroup
          key={group}
          label={
            group === "states"
              ? t("States", "Negeri", "州")
              : t("Federal territories", "Wilayah persekutuan", "联邦直辖区")
          }
        >
          {options.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
export function PlaceFields({
  t,
  state = "",
  area = "",
}: {
  t: T;
  state?: string;
  area?: string;
}) {
  return (
    <div className="ll-fields">
      <label>
        {label(t, "state")}
        <select name="state" defaultValue={state} required>
          <option value="" disabled>
            {t("Choose a location", "Pilih lokasi", "选择地点")}
          </option>
          <StateOptions t={t} />
        </select>
      </label>
      <label>
        {label(t, "area")}
        <input
          name="area"
          defaultValue={area}
          minLength={2}
          maxLength={80}
          required
          placeholder={t("e.g. Shah Alam", "cth. Shah Alam", "例如 Shah Alam")}
        />
      </label>
    </div>
  );
}
