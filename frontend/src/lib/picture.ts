/**
 * A copy of a picture that is no larger than the site shows it. A phone's camera makes files
 * of many megabytes, which take minutes to send with a weak signal. When a copy cannot be
 * made or is no smaller, the picture stays as it is and the server decides about it.
 */
export async function shrinkPicture(file: File, maxWidth: number, maxHeight: number): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const paper = canvas.getContext('2d');
    if (!paper) return file;
    paper.fillStyle = '#fff'; // a JPEG has no transparent parts
    paper.fillRect(0, 0, canvas.width, canvas.height);
    paper.drawImage(image, 0, 0, canvas.width, canvas.height);
    const copy = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
    return copy && copy.size < file.size ? new File([copy], 'picture.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
