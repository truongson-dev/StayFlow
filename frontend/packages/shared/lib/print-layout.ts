export interface PrintPaper {
  width: number;
  height?: number;
}

/** Physical millimetres; an unspecified page height represents a continuous roll. */
export function fitPrintImage(imageWidth: number, imageHeight: number, paper: PrintPaper) {
  const margin = 4;
  if (
    ![imageWidth, imageHeight, paper.width, paper.height ?? 1].every((value) => Number.isFinite(value) && value > 0) ||
    paper.width <= margin * 2 ||
    (paper.height !== undefined && paper.height <= margin * 2)
  ) {
    throw new Error('Invalid print dimensions.');
  }
  const scale = Math.min(
    (paper.width - margin * 2) / imageWidth,
    paper.height === undefined ? Infinity : (paper.height - margin * 2) / imageHeight,
  );
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    pageWidth: paper.width,
    pageHeight: paper.height ?? height + margin * 2,
    width,
    height,
    x: (paper.width - width) / 2,
    y: margin,
  };
}
