const { withAppBuildGradle } = require('expo/config-plugins');

const marker = '// StayFlow release signing';

// Keystore and passwords stay outside the repo; prebuild would erase a hand-edited build.gradle.
// Release builds fail without them unless -PstayflowDebugSignedRelease=true (test-only APKs such as CI).
const signing = `
${marker}
def stayflowSigningFile = file(System.getenv('STAYFLOW_RELEASE_SIGNING') ?: "\${System.getProperty('user.home')}/.stayflow-signing/release.properties")
def stayflowDebugSignedRelease = (findProperty('stayflowDebugSignedRelease') ?: 'false').toBoolean()
if (stayflowSigningFile.isFile()) {
    def stayflowSigning = new Properties()
    stayflowSigningFile.withInputStream { stayflowSigning.load(it) }
    def stayflowStore = new File(stayflowSigning.getProperty('storeFile'))
    android {
        signingConfigs {
            release {
                storeFile stayflowStore.isAbsolute() ? stayflowStore : new File(stayflowSigningFile.parentFile, stayflowStore.path)
                storePassword stayflowSigning.getProperty('storePassword')
                keyAlias stayflowSigning.getProperty('keyAlias')
                keyPassword stayflowSigning.getProperty('keyPassword')
            }
        }
        buildTypes.release.signingConfig signingConfigs.release
    }
} else if (!stayflowDebugSignedRelease) {
    gradle.taskGraph.whenReady { graph ->
        if (graph.allTasks.any { it.project == project && it.name ==~ /(package|bundle)Release/ }) {
            throw new GradleException("Release signing missing: \${stayflowSigningFile}. Set STAYFLOW_RELEASE_SIGNING, or pass -PstayflowDebugSignedRelease=true for a test-only APK.")
        }
    }
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('ReleaseSigning requires a Groovy app/build.gradle');
    }
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents = `${mod.modResults.contents.trimEnd()}\n${signing}`;
    }
    return mod;
  });
};
