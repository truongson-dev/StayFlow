// A retained Android image can contain unrelated media. Remove only copies of this exact fixture asset.
export function ownedFixturePhotos(checksums, expectedSha256) {
  if (!/^[a-f0-9]{64}$/.test(expectedSha256)) throw new Error('Invalid fixture asset hash');
  return checksums.split('\n').flatMap((line) => {
    const match = /^([a-f0-9]{64})\s+(\/sdcard\/Pictures\/icon[^/\r\n]*\.png)$/.exec(line);
    return match?.[1] === expectedSha256 ? [match[2]] : [];
  });
}
