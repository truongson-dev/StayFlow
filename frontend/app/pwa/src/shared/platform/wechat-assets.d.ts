declare module 'wechat-qr-assets' {
  interface Mat {
    data32F: Float32Array;
    delete(): void;
  }
  interface Mats {
    size(): number;
    get(index: number): Mat;
    delete(): void;
  }
  interface Texts {
    size(): number;
    get(index: number): string;
    delete(): void;
  }
  interface Detector {
    detectAndDecode(image: Mat, points: Mats): Texts;
  }
  interface OpenCv {
    FS_createDataFile(
      parent: string,
      name: string,
      data: Uint8Array,
      read: boolean,
      write: boolean,
      own: boolean,
    ): void;
    wechat_qrcode_WeChatQRCode: new (a: string, b: string, c: string, d: string) => Detector;
    MatVector: new () => Mats;
    matFromImageData(image: ImageData): Mat;
  }
  export const cv: Promise<OpenCv>;
  export const detect_prototxt: Uint8Array;
  export const detect_caffemodel: Uint8Array;
  export const sr_prototxt: Uint8Array;
  export const sr_caffemodel: Uint8Array;
}
