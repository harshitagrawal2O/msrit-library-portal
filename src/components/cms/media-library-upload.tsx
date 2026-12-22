"use client";

import { useRouter } from "next/navigation";
import { MediaUploader } from "./media-uploader";

/** The upload form on the media library page: reloads the list when a file has been added. */
export function MediaLibraryUpload() {
  const router = useRouter();
  return <MediaUploader onUploaded={() => router.refresh()} />;
}
