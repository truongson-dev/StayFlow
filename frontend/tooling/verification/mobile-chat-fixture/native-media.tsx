// Browser replacements for native viewer surfaces. Selection, drafts and sends use the real screen.
export function VideoAttachment({ name, source }: { name: string; source: { uri: string } }) {
  return <video aria-label={name} poster={source.uri} style={{ width: '100%', aspectRatio: '1' }} />;
}
export function ImageViewer({ onClose }: { onClose: () => void }) {
  return <button onClick={onClose}>Close viewer</button>;
}
