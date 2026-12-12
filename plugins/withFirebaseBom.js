const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withFirebaseBom(config, { bom = '34.19.0' } = {}) {
  return withProjectBuildGradle(config, (config) => {
    const marker = "set('react-native', [versions: [firebase: [bom:";
    if (!config.modResults.contents.includes(marker)) {
      config.modResults.contents += `
 
// Keep React Native Firebase 27.1.0 compatible with Expo SDK 54's Kotlin compiler.
project.ext {
  set('react-native', [versions: [firebase: [bom: '${bom}']]])
}
`;
    }
    return config;
  });
};
