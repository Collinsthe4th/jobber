export const STATUSES = ["new", "saved", "tailored", "applied", "interviewing", "offer", "rejected", "archived"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<Status, string> = {
  new: "New",
  saved: "Saved",
  tailored: "Tailored",
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  archived: "Archived",
};

export const ELIGIBILITY_OPTIONS = [
  { value: "global", label: "Worldwide" },
  { value: "africa", label: "Africa eligible" },
  { value: "emea", label: "EMEA" },
  { value: "unknown", label: "Unclear" },
  { value: "restricted", label: "Restricted" },
] as const;

export const SOURCE_OPTIONS = [
  { value: "himalayas", label: "Himalayas" },
  { value: "jobicy", label: "Jobicy" },
  { value: "remotive", label: "Remotive" },
  { value: "remoteok", label: "Remote OK" },
  { value: "arbeitnow", label: "Arbeitnow" },
] as const;

export const SOURCE_LABELS: Record<string, string> = {
  himalayas: "Himalayas",
  jobicy: "Jobicy",
  remotive: "Remotive",
  remoteok: "Remote OK",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  url: "Imported link",
  manual: "Added by hand",
};
