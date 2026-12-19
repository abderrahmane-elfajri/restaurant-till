export const LINE_STATUS = {
  new: "New",
  sent: "Waiting",
  in_progress: "In progress",
  ready: "Ready",
  served: "Served",
  cancelled: "Cancelled",
} as const;

export const LINE_STATUS_VARIANT = {
  new: "outline",
  sent: "secondary",
  in_progress: "info",
  ready: "success",
  served: "outline",
  cancelled: "destructive",
} as const;

export const ORDER_STATUS = {
  open: "Open",
  held: "On hold",
  paid: "Paid",
  void: "Void",
  refunded: "Refunded",
} as const;

export const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  cheque: "Cheque",
  meal_voucher: "Meal voucher",
  gift_voucher: "Gift voucher",
  other: "Other",
};

export const COURSE_LABEL = {
  starter: "Starter",
  main: "Main",
  dessert: "Dessert",
  drink: "Drink",
} as const;

export const COURSE_PLURAL: Record<string, string> = {
  starter: "starters",
  main: "mains",
  dessert: "desserts",
  drink: "drinks",
};
