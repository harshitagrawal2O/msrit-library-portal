export const HOD_REQUEST_TYPE_LABEL = {
  add_to_website: "Add something to the website",
  buy_books: "Buy books",
  publish_notice: "Publish a notice",
  other: "Something else",
} as const;

export const HOD_REQUEST_STATUS_LABEL = { open: "Open", in_progress: "In progress", done: "Done" } as const;
export const HOD_REQUEST_STATUS_TONE = { open: "warn", in_progress: "info", done: "ok" } as const;
