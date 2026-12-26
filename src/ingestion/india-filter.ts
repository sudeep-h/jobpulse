export interface IndiaFilterCandidate {
  title?: string | null;
  location?: string | null;
  secondaryLocations?: string[] | null;
  country?: string | null;
  isRemote?: boolean | null;
  workMode?: string | null;
}

const INDIA_LOCATION_PATTERN =
  /\b(india|bharat|bengaluru|bangalore|blr|hyderabad|hyd|pune|mumbai|navi mumbai|thane|chennai|madras|gurugram|gurgaon|noida|greater noida|new delhi|delhi\s*ncr|delhi|ncr|kolkata|calcutta|ahmedabad|gandhinagar|kochi|cochin|coimbatore|jaipur|indore|thiruvananthapuram|trivandrum|chandigarh|mohali|nagpur|vadodara|mysuru|mysore|mangaluru|mangalore|visakhapatnam|vizag|bhubaneswar|surat|lucknow|karnataka|telangana|maharashtra|tamil nadu|haryana|uttar pradesh|west bengal|gujarat|kerala|rajasthan|madhya pradesh|andhra pradesh|odisha|punjab)\b/i;

// Strict uppercase IN country code markers (avoids matching lowercase English word "in")
const INDIA_CODE_PATTERN =
  /(?:,\s*IN(?:\b|$)|\(\s*IN\s*\)|(?:^|\s|[-/])IN\s*-\s*Remote|Remote\s*[-/(]\s*IN\b)/;

const REMOTE_HINT_PATTERN = /\b(remote|distributed|work from home|wfh|anywhere)\b/i;

const WORLDWIDE_OR_APAC_PATTERN =
  /\b(worldwide|anywhere|work from anywhere|global|apac|asia[\s-]pacific|south asia|all regions|international)\b/i;

const FOREIGN_ONLY_QUALIFIER_PATTERN =
  /\b(us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|emea|latam|canada|north america|australia|singapore|germany|france|europe)\s+only\b/i;

const FOREIGN_REGION_PATTERN =
  /\b(united states|usa|u\.s\.a\.|u\.s\.|united kingdom|u\.k\.|uk|england|scotland|wales|london|manchester|canada|toronto|vancouver|montreal|ottawa|germany|berlin|munich|hamburg|frankfurt|france|paris|lyon|netherlands|amsterdam|rotterdam|ireland|dublin|spain|madrid|barcelona|portugal|lisbon|porto|poland|warsaw|krakow|sweden|stockholm|norway|oslo|denmark|copenhagen|finland|helsinki|switzerland|zurich|geneva|austria|vienna|belgium|brussels|italy|milan|rome|czech|prague|romania|bucharest|hungary|budapest|greece|athens|europe|eu|emea|latam|latin america|south america|north america|americas|brazil|sao paulo|são paulo|mexico|argentina|colombia|chile|australia|sydney|melbourne|brisbane|new zealand|auckland|japan|tokyo|osaka|south korea|korea|seoul|china|beijing|shanghai|shenzhen|hong kong|taiwan|taipei|vietnam|thailand|bangkok|indonesia|jakarta|malaysia|kuala lumpur|philippines|manila|israel|tel aviv|uae|dubai|abu dhabi|saudi|riyadh|egypt|south africa|africa|middle east|mena|california|new york|san francisco|seattle|austin|boston|chicago|texas|washington|massachusetts|colorado|florida|georgia|virginia|illinois|atlanta|denver|miami|dallas|los angeles|san jose|palo alto|mountain view|menlo park|san diego|portland|philadelphia|phoenix|detroit|minneapolis)\b/i;

// Strict uppercase US/EU/UK/CA abbreviations (case-sensitive)
const FOREIGN_CODE_PATTERN = /(?<![A-Za-z])(US|USA|UK|EU|EMEA|LATAM|EST|PST|CST|MST|CET|GMT|BST)(?![A-Za-z])/;

/**
 * Determine whether INGEST_INDIA_ONLY filtering is active.
 * Defaults to true to protect Neon free-tier storage and keep discovery India-first.
 */
export function isIndiaOnlyEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.INGEST_INDIA_ONLY?.trim().toLowerCase();
  if (!raw) return true;
  if (raw === "false" || raw === "0" || raw === "no" || raw === "off") {
    return false;
  }
  return true;
}

/**
 * Return true for jobs located in India (including major tech hubs and Remote - India)
 * OR genuine Worldwide / APAC / Anywhere remote roles.
 * Rejects foreign-only onsite/hybrid roles and region-locked US/UK/EU/CA/EMEA/LATAM remote roles.
 */
export function isIndiaRelevantJob(job: IndiaFilterCandidate): boolean {
  const country = job.country?.trim() ?? "";
  if (/^(in|ind|india)$/i.test(country)) {
    return true;
  }

  const locationParts = [
    job.location?.trim() ?? "",
    ...(job.secondaryLocations ?? []).map((loc) => loc?.trim() ?? ""),
  ].filter(Boolean);
  const locationText = locationParts.join(" | ");
  const titleText = job.title?.trim() ?? "";
  const combinedText = [locationText, country, titleText].filter(Boolean).join(" | ");

  // 1. Direct India location or country-code match
  if (INDIA_LOCATION_PATTERN.test(combinedText) || INDIA_CODE_PATTERN.test(locationText) || INDIA_CODE_PATTERN.test(titleText)) {
    return true;
  }

  // 2. Must be remote to qualify outside India
  const isRemote =
    job.isRemote === true ||
    job.workMode?.trim().toUpperCase() === "REMOTE" ||
    REMOTE_HINT_PATTERN.test(locationText) ||
    REMOTE_HINT_PATTERN.test(titleText);

  if (!isRemote) {
    return false;
  }

  // 3. Reject explicit foreign-only qualifiers (e.g., "US only", "EU only")
  if (FOREIGN_ONLY_QUALIFIER_PATTERN.test(combinedText)) {
    return false;
  }

  // 4. Explicit Worldwide / APAC / Anywhere remote qualifies (unless restricted above)
  const hasForeignRegion =
    FOREIGN_REGION_PATTERN.test(locationText) ||
    FOREIGN_REGION_PATTERN.test(country) ||
    FOREIGN_CODE_PATTERN.test(locationText) ||
    FOREIGN_CODE_PATTERN.test(country) ||
    FOREIGN_CODE_PATTERN.test(titleText) ||
    FOREIGN_REGION_PATTERN.test(titleText);

  if (WORLDWIDE_OR_APAC_PATTERN.test(locationText) || WORLDWIDE_OR_APAC_PATTERN.test(country)) {
    return !hasForeignRegion || /\b(worldwide|work from anywhere|anywhere)\b/i.test(locationText);
  }

  // 5. Foreign-region-locked remote roles are rejected
  if (hasForeignRegion) {
    return false;
  }

  // 6. Unscoped pure "Remote" with no country restriction qualifies
  if (!locationText || /^remote$/i.test(locationText) || REMOTE_HINT_PATTERN.test(locationText)) {
    return true;
  }

  return false;
}
