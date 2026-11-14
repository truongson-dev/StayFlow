/** Original SVG markup with a browser image URI, encoded only when requested. */
export interface SvgAssetSource {
  readonly xml: string;
  readonly uri: string;
  readonly width: number;
  readonly height: number;
}
