import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

const APP = join(__dirname, "..");
const PICKER_HOME = "features/coach-settings/domain/useCoachSettings.ts";
const CHOOSE = "Lets you choose a picture of your school's PayNow QR code.";
const SAVE = "Saves the PayNow QR to your photos, so your bank app can scan it.";

const DEVICE_PACKAGE =
  /^(expo-(camera|audio|av|barcode-scanner|speech-recognition)(\/.*)?|react-native-(vision-camera.*|camera.*|audio.*|image-picker|image-crop-picker|webrtc|qrcode-scanner)(\/.*)?|@react-native-voice\/voice)$/;
const DEVICE_CODE =
  /\b(launchCamera(Async)?|(request|get|use)(Camera|Microphone|Recording)Permissions(Async)?|getUserMedia|new (window\.|globalThis\.)?(MediaRecorder|(webkit)?SpeechRecognition|BarcodeDetector)|scanFromURLAsync|PERMISSIONS\.(CAMERA|RECORD_AUDIO))\b|<input\b[^>]*\scapture\b/;
const PICKER = /["'`]expo-image-picker(\/[^"'`]*)?["'`]/;
const QUOTED = /["'`]([^"'`\s]+)["'`]/g;

type Src = { file: string; code: string };

function walk(dir: string): Src[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".") || ["node_modules", "dist", "ios", "android"].includes(e.name)) return [];
    const full = join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    if (!/\.[jt]sx?$/.test(e.name) || /\.test\.[jt]sx?$/.test(e.name)) return [];
    return [{ file: relative(APP, full).split(sep).join("/"), code: readFileSync(full, "utf8") }];
  });
}

const usesDevice = (code: string) =>
  DEVICE_CODE.test(code) || [...code.matchAll(QUOTED)].some((m) => DEVICE_PACKAGE.test(m[1]));

const ALL = walk(APP);
const json = (name: string) => JSON.parse(readFileSync(join(APP, name), "utf8"));
const { expo } = json("app.json");
const entriesOf = (name: string) => expo.plugins.filter((p: unknown) => [p].flat()[0] === name);

describe("the phone app asks for photos only: a camera or microphone needs a new store build and review", () => {
  it.each([
    "ImagePicker.launchCameraAsync()",
    "ImagePicker.requestCameraPermissionsAsync()",
    "const [p] = useCameraPermissions()",
    'import { CameraView } from "expo-camera"',
    'require("expo-audio")',
    'import { launchImageLibrary } from "react-native-image-picker"',
    "const recorder = new MediaRecorder(stream)",
    "const recorder = new window.MediaRecorder(stream)",
    'import { Camera } from "react-native-vision-camera"',
    "navigator.mediaDevices.getUserMedia({ audio: true })",
    "PermissionsAndroid.PERMISSIONS.RECORD_AUDIO",
    '<input type="file" capture="environment" />',
    '<input type="file" capture />',
  ])("recognises %s", (sample) => {
    expect(usesDevice(sample)).toBe(true);
  });

  it.each(['<input type="file" accept="image/*" />', 'const text = "Point your camera at the QR";', "const capture = true;", 'const message = "MediaRecorder is unsupported"'])(
    "leaves %s alone",
    (sample) => {
      expect(usesDevice(sample)).toBe(false);
    }
  );

  it("no source file uses a camera, a microphone or a scanner", () => {
    expect(ALL.length).toBeGreaterThan(200);
    expect(ALL.filter((s) => usesDevice(s.code)).map((s) => s.file)).toEqual([]);
  });

  it("no camera, microphone or scanner package is installed", () => {
    const { dependencies, devDependencies } = json("package.json");
    expect(Object.keys({ ...dependencies, ...devDependencies }).filter((d) => DEVICE_PACKAGE.test(d))).toEqual([]);
  });

  it(`only ${PICKER_HOME} uses the image picker`, () => {
    expect(ALL.filter((s) => PICKER.test(s.code)).map((s) => s.file)).toEqual([PICKER_HOME]);
  });

  it("app.json asks for no Android permission of its own: the packages add the ones they need", () => {
    expect(expo.android.permissions).toBeUndefined();
  });

  it("app.json turns the picker's camera and microphone off and blocks both on Android", () => {
    expect(entriesOf("expo-image-picker")).toEqual([
      ["expo-image-picker", { photosPermission: CHOOSE, cameraPermission: false, microphonePermission: false }],
    ]);
    expect([...(expo.android.blockedPermissions ?? [])].sort()).toEqual([
      "android.permission.CAMERA",
      "android.permission.RECORD_AUDIO",
    ]);
  });

  it("saving shows the approved texts and asks Android for no photo, video or audio reading", () => {
    expect(entriesOf("expo-media-library")).toEqual([
      ["expo-media-library", { photosPermission: CHOOSE, savePhotosPermission: SAVE, granularPermissions: [] }],
    ]);
  });
});
