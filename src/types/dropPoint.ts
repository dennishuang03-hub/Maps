export interface DropPoint {
  /** Unique per row. Equals `id` except where the source sheet repeats a code. */
  key: string;
  id: string;
  name: string;
  hub: string;
  province: string;
  model: string;
  fungsi: string;
  /** "Kode Agent" from the source sheet: AGENT01, AGENT02, ... */
  agent: string;
  address: string;
  lat: number;
  lng: number;
  hours: string;
}
