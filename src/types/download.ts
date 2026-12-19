export type Download = {
  name: string;
  path: string;
  destination?: string;
  url: string;
  previewUrl: string;
  source: string;
  fileType: string;
  status: string;
  downloadedBytes: number;
  totalBytes: number | null;
};
