import AppKit
import Vision

for path in CommandLine.arguments.dropFirst() {
  guard let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    FileHandle.standardError.write(Data("no picture at \(path)\n".utf8))
    exit(2)
  }
  let request = VNDetectBarcodesRequest()
  request.symbologies = [.qr]
  try VNImageRequestHandler(cgImage: image).perform([request])
  for found in request.results ?? [] { print(found.payloadStringValue ?? "") }
}
