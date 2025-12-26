# SB3 to APK Converter

A tool to convert Scratch 3.0 (`.sb3`) files to Android APKs.

## Prerequisites

To build APKs, you perform a "native build" which requires:
1.  **JDK (Java Development Kit)**: Version 8 or 11 is recommended.
2.  **Android SDK**: Installed and `ANDROID_HOME` configured.
3.  **Gradle**: Installed and in your PATH.

## Installation

1.  Open a terminal in this directory.
2.  Install dependencies:
    ```bash
    npm install
    ```

## Usage

Run the script with Node.js:

```bash
node convert.js --input "path/to/your/project.sb3"
```

### Options

*   `--input` (`-i`): Path to the `.sb3` file (Required).
*   `--name` (`-n`): Name of the App (e.g., "Super Mario").
*   `--packageId` (`-p`): Package ID (e.g., `com.mysite.game`).
*   `--icon` (`-c`): Path to a 1024x1024 png icon.
*   `--aab`: Build an Android App Bundle (.aab) instead of an APK.

## Publishing to Play Store

To generate a **Signed Release AAB** ready for upload:

1.  Run `convert.js` first (without `--aab` is fine, just to generate the project).
2.  Run the release script:

```bash
node release.js --input "path/to/project.sb3" --password "your-secure-password"
```

*   **Keystore**: The script will generate a `release.keystore` file if one doesn't exist. **KEEP THIS FILE SAFE!** You need it to update your app.
*   **Input**: Must match the input file used in `convert.js` so it finds the correct build folder.


If the **APK build fails**:
*   The script will still generate an HTML version in a `build_...` directory.
*   It generates a Cordova project in `build_.../cordova_project`.
*   You can open `build_.../cordova_project/platforms/android` in **Android Studio** to try building it manually and diagnose SDK issues.
