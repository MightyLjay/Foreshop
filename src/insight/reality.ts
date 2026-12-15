/** What really happened after a decision was made. Filled in here, used by the reality check. */
export interface Actual {
  servedBefore: number;
  servedAfter: number;
  weeks: number;
  checkedAt: string;
}
