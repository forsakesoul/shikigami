// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Planner",
    platforms: [.macOS(.v13)],
    products: [.library(name: "Planner", type: .dynamic, targets: ["Planner"])],
    dependencies: [],
    targets: [
        .target(name: "Planner"),
    ],
    swiftLanguageModes: [.v5]
)
