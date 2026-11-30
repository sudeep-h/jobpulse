"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PreferredWorkMode, UserProfileResponse } from "@/lib/profile";

const PRESET_INDIA_LOCATIONS = [
  "Bengaluru",
  "Hyderabad",
  "Pune",
  "Delhi NCR",
  "Chennai",
  "Mumbai",
  "Gurugram",
  "Noida",
  "Remote (India)",
];

const PRESET_TARGET_ROLES = [
  "Backend Engineer",
  "Full Stack Engineer",
  "Frontend Engineer",
  "Software Engineer",
  "Data Engineer",
  "DevOps / SRE",
  "ML / AI Engineer",
  "Platform Engineer",
];

const WORK_MODE_OPTIONS: Array<{ value: PreferredWorkMode; label: string }> = [
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "ONSITE", label: "On-site" },
];

type FieldErrors = Partial<
  Record<
    "headline" | "experienceYears" | "preferredLocations" | "preferredWorkModes" | "targetRoles",
    string
  >
>;

export function ProfileForm({ initialData }: { initialData: UserProfileResponse }) {
  const router = useRouter();
  const [headline, setHeadline] = useState(initialData.profile.headline ?? "");
  const [experienceYears, setExperienceYears] = useState(
    initialData.profile.experienceYears !== null
      ? String(initialData.profile.experienceYears)
      : "",
  );
  const [preferredWorkModes, setPreferredWorkModes] = useState<PreferredWorkMode[]>(
    initialData.profile.preferredWorkModes,
  );
  const [preferredLocations, setPreferredLocations] = useState<string[]>(
    initialData.profile.preferredLocations,
  );
  const [targetRoles, setTargetRoles] = useState<string[]>(initialData.profile.targetRoles);

  const [locationInput, setLocationInput] = useState("");
  const [roleInput, setRoleInput] = useState("");

  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formBanner, setFormBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const toggleWorkMode = (mode: PreferredWorkMode) => {
    setPreferredWorkModes((prev) =>
      prev.includes(mode) ? prev.filter((item) => item !== mode) : [...prev, mode],
    );
  };

  const toggleItem = (
    item: string,
    current: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    limit: number,
  ) => {
    const exists = current.some((v) => v.toLowerCase() === item.toLowerCase());
    if (exists) {
      setter(current.filter((v) => v.toLowerCase() !== item.toLowerCase()));
      return;
    }
    if (current.length >= limit) {
      return;
    }
    setter([...current, item]);
  };

  const addCustomLocation = () => {
    const trimmed = locationInput.trim();
    if (!trimmed) return;
    if (preferredLocations.length >= 15) {
      setFieldErrors((prev) => ({
        ...prev,
        preferredLocations: "Select at most 15 preferred locations",
      }));
      return;
    }
    if (!preferredLocations.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      setPreferredLocations((prev) => [...prev, trimmed]);
    }
    setFieldErrors((prev) => ({ ...prev, preferredLocations: undefined }));
    setLocationInput("");
  };

  const addCustomRole = () => {
    const trimmed = roleInput.trim();
    if (!trimmed) return;
    if (targetRoles.length >= 10) {
      setFieldErrors((prev) => ({
        ...prev,
        targetRoles: "Select at most 10 target roles",
      }));
      return;
    }
    if (!targetRoles.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      setTargetRoles((prev) => [...prev, trimmed]);
    }
    setFieldErrors((prev) => ({ ...prev, targetRoles: undefined }));
    setRoleInput("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormBanner(null);

    const nextErrors: FieldErrors = {};
    const trimmedHeadline = headline.trim();
    if (trimmedHeadline.length > 160) {
      nextErrors.headline = "Headline must be 160 characters or fewer";
    }

    let parsedExperience: number | null = null;
    if (experienceYears.trim() !== "") {
      const numeric = Number(experienceYears);
      if (Number.isNaN(numeric) || !Number.isFinite(numeric)) {
        nextErrors.experienceYears = "Enter a valid number of years";
      } else if (numeric < 0 || numeric > 50) {
        nextErrors.experienceYears = "Experience must be between 0 and 50 years";
      } else {
        parsedExperience = Math.round(numeric * 10) / 10;
      }
    }

    if (preferredLocations.length > 15) {
      nextErrors.preferredLocations = "Select at most 15 preferred locations";
    }
    if (targetRoles.length > 10) {
      nextErrors.targetRoles = "Select at most 10 target roles";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormBanner({
        type: "error",
        message: "Please resolve the highlighted validation errors before saving.",
      });
      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          headline: trimmedHeadline.length > 0 ? trimmedHeadline : null,
          experienceYears: parsedExperience,
          preferredLocations,
          preferredWorkModes,
          targetRoles,
        }),
      });

      const payload = (await response.json()) as
        | UserProfileResponse
        | { error?: { message?: string; details?: Array<{ path?: string; message?: string }> } };

      if (!response.ok) {
        const errorBody = "error" in payload ? payload.error : undefined;
        const apiFieldErrors: FieldErrors = {};
        if (Array.isArray(errorBody?.details)) {
          for (const detail of errorBody.details) {
            if (detail.path && detail.message) {
              const key = detail.path.split(".")[0] as keyof FieldErrors;
              apiFieldErrors[key] = detail.message;
            }
          }
        }
        setFieldErrors(apiFieldErrors);
        setFormBanner({
          type: "error",
          message: errorBody?.message ?? "Unable to save profile changes.",
        });
        return;
      }

      const updated = payload as UserProfileResponse;
      setHeadline(updated.profile.headline ?? "");
      setExperienceYears(
        updated.profile.experienceYears !== null
          ? String(updated.profile.experienceYears)
          : "",
      );
      setPreferredWorkModes(updated.profile.preferredWorkModes);
      setPreferredLocations(updated.profile.preferredLocations);
      setTargetRoles(updated.profile.targetRoles);
      setFormBanner({
        type: "success",
        message: "Your JobPulse career profile has been saved.",
      });
      router.refresh();
    } catch {
      setFormBanner({
        type: "error",
        message: "Network error while saving profile. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formBanner && (
        <div
          role={formBanner.type === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            formBanner.type === "success"
              ? "border-[#A8DAB5] bg-[#E6F4EA] text-[#137333]"
              : "border-[#F6AEA9] bg-[#FCE8E6] text-[#C5221F]"
          }`}
        >
          {formBanner.message}
        </div>
      )}

      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#202124]">Career Summary</h2>
        <p className="mt-1 text-xs text-[#5F6368]">
          Used to tailor your future deterministic job matching and India IT market preferences.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label
              htmlFor="headline"
              className="block text-sm font-medium text-[#202124]"
            >
              Professional Headline
            </label>
            <input
              id="headline"
              name="headline"
              type="text"
              maxLength={160}
              value={headline}
              onChange={(event) => setHeadline(event.target.value)}
              placeholder="e.g. Backend Engineer · TypeScript, Go & PostgreSQL"
              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#202124] placeholder:text-[#80868B] focus:outline-none focus:ring-2 ${
                fieldErrors.headline
                  ? "border-[#C5221F] focus:ring-[#FCE8E6]"
                  : "border-[#DADCE0] focus:border-[#1A73E8] focus:ring-[#E8F0FE]"
              }`}
            />
            {fieldErrors.headline ? (
              <p className="mt-1.5 text-xs text-[#C5221F]">{fieldErrors.headline}</p>
            ) : (
              <p className="mt-1.5 text-xs text-[#5F6368]">{headline.length}/160 characters</p>
            )}
          </div>

          <div>
            <label
              htmlFor="experienceYears"
              className="block text-sm font-medium text-[#202124]"
            >
              Years of Experience
            </label>
            <input
              id="experienceYears"
              name="experienceYears"
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={experienceYears}
              onChange={(event) => setExperienceYears(event.target.value)}
              placeholder="e.g. 3.5"
              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#202124] placeholder:text-[#80868B] focus:outline-none focus:ring-2 ${
                fieldErrors.experienceYears
                  ? "border-[#C5221F] focus:ring-[#FCE8E6]"
                  : "border-[#DADCE0] focus:border-[#1A73E8] focus:ring-[#E8F0FE]"
              }`}
            />
            {fieldErrors.experienceYears && (
              <p className="mt-1.5 text-xs text-[#C5221F]">{fieldErrors.experienceYears}</p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#202124]">Work Mode Preferences</h2>
        <p className="mt-1 text-xs text-[#5F6368]">
          Select one or more work arrangements you are open to.
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          {WORK_MODE_OPTIONS.map((option) => {
            const selected = preferredWorkModes.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleWorkMode(option.value)}
                className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                  selected
                    ? "border-[#1A73E8] bg-[#E8F0FE] text-[#1967D2]"
                    : "border-[#DADCE0] bg-white text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
                }`}
              >
                {selected ? "✓ " : ""}
                {option.label}
              </button>
            );
          })}
        </div>
        {fieldErrors.preferredWorkModes && (
          <p className="mt-2 text-xs text-[#C5221F]">{fieldErrors.preferredWorkModes}</p>
        )}
      </section>

      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#202124]">Preferred Locations</h2>
        <p className="mt-1 text-xs text-[#5F6368]">
          Pick India IT hubs or add custom cities ({preferredLocations.length}/15 selected).
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {PRESET_INDIA_LOCATIONS.map((city) => {
            const active = preferredLocations.some(
              (v) => v.toLowerCase() === city.toLowerCase(),
            );
            return (
              <button
                key={city}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  toggleItem(city, preferredLocations, setPreferredLocations, 15)
                }
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#1A73E8] bg-[#E8F0FE] text-[#1967D2]"
                    : "border-[#DADCE0] bg-[#F8F9FA] text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
                }`}
              >
                {active ? "✓ " : "+ "}
                {city}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex gap-2">
          <input
            type="text"
            value={locationInput}
            onChange={(event) => setLocationInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCustomLocation();
              }
            }}
            placeholder="Add another city (e.g. Kochi, Ahmedabad)"
            className="flex-1 rounded-xl border border-[#DADCE0] bg-white px-3.5 py-2 text-sm text-[#202124] placeholder:text-[#80868B] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
          />
          <button
            type="button"
            onClick={addCustomLocation}
            className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-sm font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE]"
          >
            Add
          </button>
        </div>

        {preferredLocations.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#DADCE0] pt-4">
            {preferredLocations.map((city) => (
              <span
                key={city}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]"
              >
                {city}
                <button
                  type="button"
                  aria-label={`Remove ${city}`}
                  onClick={() =>
                    setPreferredLocations((prev) => prev.filter((item) => item !== city))
                  }
                  className="cursor-pointer rounded-full px-1 hover:bg-[#D2E3FC]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {fieldErrors.preferredLocations && (
          <p className="mt-2 text-xs text-[#C5221F]">{fieldErrors.preferredLocations}</p>
        )}
      </section>

      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#202124]">Target Roles</h2>
        <p className="mt-1 text-xs text-[#5F6368]">
          Roles you are targeting next ({targetRoles.length}/10 selected).
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {PRESET_TARGET_ROLES.map((role) => {
            const active = targetRoles.some(
              (v) => v.toLowerCase() === role.toLowerCase(),
            );
            return (
              <button
                key={role}
                type="button"
                aria-pressed={active}
                onClick={() => toggleItem(role, targetRoles, setTargetRoles, 10)}
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#1A73E8] bg-[#E8F0FE] text-[#1967D2]"
                    : "border-[#DADCE0] bg-[#F8F9FA] text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
                }`}
              >
                {active ? "✓ " : "+ "}
                {role}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex gap-2">
          <input
            type="text"
            value={roleInput}
            onChange={(event) => setRoleInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCustomRole();
              }
            }}
            placeholder="Add custom role (e.g. Staff Security Engineer)"
            className="flex-1 rounded-xl border border-[#DADCE0] bg-white px-3.5 py-2 text-sm text-[#202124] placeholder:text-[#80868B] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
          />
          <button
            type="button"
            onClick={addCustomRole}
            className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-sm font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE]"
          >
            Add
          </button>
        </div>

        {targetRoles.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#DADCE0] pt-4">
            {targetRoles.map((role) => (
              <span
                key={role}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]"
              >
                {role}
                <button
                  type="button"
                  aria-label={`Remove ${role}`}
                  onClick={() =>
                    setTargetRoles((prev) => prev.filter((item) => item !== role))
                  }
                  className="cursor-pointer rounded-full px-1 hover:bg-[#D2E3FC]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {fieldErrors.targetRoles && (
          <p className="mt-2 text-xs text-[#C5221F]">{fieldErrors.targetRoles}</p>
        )}
      </section>

      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={saving}
          className="cursor-pointer rounded-full bg-[#1A73E8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving changes..." : "Save Profile"}
        </button>
      </div>
    </form>
  );
}
