const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withFirebaseBom(config, { bom = '34.19.0', kotlin = '2.3.0' } = {}) {
  return withProjectBuildGradle(config, (config) => {
    let gradle = config.modResults.contents;

    // Expo SDK 54 defaults to Kotlin 2.1.20. Firebase Auth 24.2.0,
    // selected by BoM 34.19.0, contains Kotlin 2.3.0 metadata.
    // Pin the compiler explicitly so it can read that metadata.
    const kotlinClasspath = /classpath\(['"]org\.jetbrains\.kotlin:kotlin-gradle-plugin['"]\)/;
    if (kotlinClasspath.test(gradle)) {
      gradle = gradle.replace(
        kotlinClasspath,
        "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin:" + kotlin + "')"
      );
    }

    const marker = "set('react-native', [versions: [firebase: [bom:";
    if (!gradle.includes(marker)) {
      gradle += `

// Keep React Native Firebase 27.1.0 compatible with Expo SDK 54.
project.ext {
  set('react-native', [versions: [firebase: [bom: '${bom}']]])
}
`;
    }

    config.modResults.contents = gradle;
    return config;
  });
};
