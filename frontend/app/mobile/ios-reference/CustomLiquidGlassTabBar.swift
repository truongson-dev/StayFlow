import SwiftUI

// MARK: - Model

enum LiquidTab: Int, CaseIterable, Identifiable {
    case home
    case staff
    case intercom
    case notifications
    case settings

    var id: Int { rawValue }

    var title: String {
        switch self {
        case .home: return "Trang chủ"
        case .staff: return "Nhân viên"
        case .intercom: return "Bộ đàm"
        case .notifications: return "Thông báo"
        case .settings: return "Cài đặt"
        }
    }

    func symbol(selected: Bool) -> String {
        switch self {
        case .home: return selected ? "house.fill" : "house"
        case .staff: return selected ? "person.2.fill" : "person.2"
        case .intercom: return "mic.fill"
        case .notifications: return selected ? "bell.fill" : "bell"
        case .settings: return selected ? "gearshape.fill" : "gearshape"
        }
    }
}

// MARK: - One continuous glass silhouette

/// A single closed path: capsule body + the soft convex crown around the center orb.
struct LiquidTabBarShape: Shape {
    var crownWidth: CGFloat = 148
    var crownHeight: CGFloat = 28

    func path(in rect: CGRect) -> Path {
        let bodyTop = rect.minY + crownHeight
        let radius = min((rect.height - crownHeight) / 2, 38)
        let centerX = rect.midX
        let crownLeft = centerX - crownWidth / 2
        let crownRight = centerX + crownWidth / 2

        var path = Path()
        path.move(to: CGPoint(x: rect.minX + radius, y: bodyTop))

        // Top edge flows into and out of the crown with shared tangent directions.
        path.addLine(to: CGPoint(x: crownLeft, y: bodyTop))
        path.addCurve(
            to: CGPoint(x: centerX, y: rect.minY),
            control1: CGPoint(x: crownLeft + 34, y: bodyTop),
            control2: CGPoint(x: centerX - 36, y: rect.minY)
        )
        path.addCurve(
            to: CGPoint(x: crownRight, y: bodyTop),
            control1: CGPoint(x: centerX + 36, y: rect.minY),
            control2: CGPoint(x: crownRight - 34, y: bodyTop)
        )

        path.addLine(to: CGPoint(x: rect.maxX - radius, y: bodyTop))
        path.addCurve(
            to: CGPoint(x: rect.maxX, y: bodyTop + radius),
            control1: CGPoint(x: rect.maxX - radius * 0.45, y: bodyTop),
            control2: CGPoint(x: rect.maxX, y: bodyTop + radius * 0.45)
        )
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - radius))
        path.addCurve(
            to: CGPoint(x: rect.maxX - radius, y: rect.maxY),
            control1: CGPoint(x: rect.maxX, y: rect.maxY - radius * 0.45),
            control2: CGPoint(x: rect.maxX - radius * 0.45, y: rect.maxY)
        )
        path.addLine(to: CGPoint(x: rect.minX + radius, y: rect.maxY))
        path.addCurve(
            to: CGPoint(x: rect.minX, y: rect.maxY - radius),
            control1: CGPoint(x: rect.minX + radius * 0.45, y: rect.maxY),
            control2: CGPoint(x: rect.minX, y: rect.maxY - radius * 0.45)
        )
        path.addLine(to: CGPoint(x: rect.minX, y: bodyTop + radius))
        path.addCurve(
            to: CGPoint(x: rect.minX + radius, y: bodyTop),
            control1: CGPoint(x: rect.minX, y: bodyTop + radius * 0.45),
            control2: CGPoint(x: rect.minX + radius * 0.45, y: bodyTop)
        )
        path.closeSubpath()
        return path
    }
}

// MARK: - Tab bar

struct CustomLiquidGlassTabBar: View {
    @Binding var selection: LiquidTab

    @Namespace private var liquidSelection
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let tint = Color(red: 0.02, green: 0.55, blue: 0.67)
    private let spring = Animation.spring(
        response: 0.45,
        dampingFraction: 0.68,
        blendDuration: 0.2
    )

    var body: some View {
        GeometryReader { proxy in
            let shape = LiquidTabBarShape()

            ZStack(alignment: .top) {
                glassSurface(shape: shape)

                HStack(spacing: 0) {
                    ForEach(LiquidTab.allCases) { tab in
                        if tab == .intercom {
                            centerButton(tab)
                        } else {
                            regularButton(tab)
                        }
                    }
                }
                .padding(.horizontal, 8)
                .padding(.top, 11)
                .frame(width: proxy.size.width, height: 112, alignment: .top)
            }
        }
        .frame(height: 112)
        .padding(.horizontal, 12)
    }

    @ViewBuilder
    private func glassSurface(shape: LiquidTabBarShape) -> some View {
        shape
            .fill(.ultraThinMaterial)
            .overlay {
                shape.fill(
                    LinearGradient(
                        colors: [
                            .white.opacity(0.42),
                            Color.cyan.opacity(0.10),
                            .white.opacity(0.18)
                        ],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
            }
            .overlay {
                shape.stroke(
                    AngularGradient(
                        colors: [
                            .white.opacity(0.95),
                            Color.cyan.opacity(0.55),
                            .white.opacity(0.16),
                            .black.opacity(0.06),
                            .white.opacity(0.78),
                            Color.cyan.opacity(0.32),
                            .white.opacity(0.95)
                        ],
                        center: .center,
                        angle: .degrees(-38)
                    ),
                    lineWidth: 1.5
                )
            }
            .shadow(color: .black.opacity(0.08), radius: 14, x: 0, y: 7)
            .shadow(color: Color.cyan.opacity(0.09), radius: 9, x: 0, y: -2)
    }

    private func regularButton(_ tab: LiquidTab) -> some View {
        let selected = selection == tab

        return Button {
            select(tab)
        } label: {
            VStack(spacing: 5) {
                ZStack {
                    if selected {
                        liquidDroplet(cornerRadius: 18)
                            .matchedGeometryEffect(id: "liquid-selection", in: liquidSelection)
                            .frame(width: 52, height: 39)
                    }

                    Image(systemName: tab.symbol(selected: selected))
                        .font(.system(size: 22, weight: selected ? .semibold : .regular))
                        .symbolRenderingMode(.monochrome)
                        .foregroundStyle(selected ? tint : Color.secondary)
                        .scaleEffect(selected ? 1.15 : 1)
                }
                .frame(height: 42)

                Text(tab.title)
                    .font(.caption2.weight(selected ? .semibold : .regular))
                    .foregroundStyle(selected ? tint : Color.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.82)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 84)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tab.title)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func centerButton(_ tab: LiquidTab) -> some View {
        let selected = selection == tab

        return Button {
            select(tab)
        } label: {
            VStack(spacing: 3) {
                ZStack {
                    if selected {
                        Circle()
                            .fill(
                                LinearGradient(
                                    colors: [.white.opacity(0.68), Color.cyan.opacity(0.18)],
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                            )
                            .matchedGeometryEffect(id: "liquid-selection", in: liquidSelection)
                    }

                    LiquidOrb(
                        tint: tint,
                        symbol: tab.symbol(selected: selected),
                        selected: selected
                    )
                }
                .frame(width: 74, height: 74)
                .contentShape(Circle())

                Text(tab.title)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(selected ? tint : Color.secondary)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Circle())
        }
        .buttonStyle(LiquidOrbButtonStyle(reduceMotion: reduceMotion))
        .offset(y: -9)
        .accessibilityLabel(tab.title)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func liquidDroplet(cornerRadius: CGFloat) -> some View {
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .fill(
                LinearGradient(
                    colors: [
                        .white.opacity(0.76),
                        Color.cyan.opacity(0.18),
                        .white.opacity(0.30)
                    ],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(.white.opacity(0.70), lineWidth: 0.8)
            }
            .shadow(color: Color.cyan.opacity(0.22), radius: 10, x: 0, y: 3)
    }

    private func select(_ tab: LiquidTab) {
        guard selection != tab else { return }
        withAnimation(reduceMotion ? .easeOut(duration: 0.18) : spring) {
            selection = tab
        }
    }
}

// MARK: - Center liquid orb

private struct LiquidOrb: View {
    let tint: Color
    let symbol: String
    let selected: Bool

    var body: some View {
        ZStack {
            Circle()
                .fill(.ultraThinMaterial)

            Circle()
                .fill(
                    RadialGradient(
                        colors: [
                            .white.opacity(0.46),
                            Color.cyan.opacity(0.54),
                            tint.opacity(0.96),
                            Color(red: 0.00, green: 0.31, blue: 0.44)
                        ],
                        center: UnitPoint(x: 0.30, y: 0.20),
                        startRadius: 2,
                        endRadius: 58
                    )
                )

            // Soft inner depth, clipped to the sphere.
            Circle()
                .stroke(Color.black.opacity(0.18), lineWidth: 8)
                .blur(radius: 5)
                .offset(x: 2, y: 5)
                .mask(Circle())

            Circle()
                .trim(from: 0.57, to: 0.82)
                .stroke(
                    LinearGradient(
                        colors: [.clear, .white.opacity(selected ? 0.98 : 0.76), .clear],
                        startPoint: .leading,
                        endPoint: .trailing
                    ),
                    style: StrokeStyle(lineWidth: 3, lineCap: .round)
                )
                .rotationEffect(.degrees(152))
                .padding(7)
                .blur(radius: 0.35)

            Ellipse()
                .fill(.white.opacity(selected ? 0.78 : 0.56))
                .frame(width: 15, height: 7)
                .blur(radius: 1.2)
                .offset(x: -17, y: -21)

            Image(systemName: symbol)
                .font(.system(size: 29, weight: .medium))
                .foregroundStyle(.white)
                .symbolRenderingMode(.monochrome)
                .shadow(color: .white.opacity(0.34), radius: 4)
        }
        .overlay {
            Circle().stroke(
                LinearGradient(
                    colors: [.white.opacity(0.95), Color.cyan.opacity(0.52), .white.opacity(0.30)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                ),
                lineWidth: 1.5
            )
        }
        .padding(5)
        .background {
            Circle()
                .fill(.white.opacity(0.78))
                .shadow(color: tint.opacity(0.25), radius: 12, x: 0, y: 5)
                .shadow(color: .black.opacity(0.10), radius: 9, x: 0, y: 6)
        }
        .scaleEffect(selected ? 1.03 : 1)
    }
}

private struct LiquidOrbButtonStyle: ButtonStyle {
    let reduceMotion: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.91 : 1)
            .brightness(configuration.isPressed ? 0.07 : 0)
            .animation(
                reduceMotion
                    ? .easeOut(duration: 0.12)
                    : .spring(response: 0.28, dampingFraction: 0.58),
                value: configuration.isPressed
            )
    }
}

// MARK: - Usage example

struct LiquidGlassTabBarDemo: View {
    @State private var selection: LiquidTab = .home

    var body: some View {
        NavigationStack {
            ZStack {
                LinearGradient(
                    colors: [Color.cyan.opacity(0.11), Color.indigo.opacity(0.06)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .ignoresSafeArea()

                Text(selection.title)
                    .font(.largeTitle.bold())
                    .foregroundStyle(.primary)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                CustomLiquidGlassTabBar(selection: $selection)
                    .padding(.bottom, 4)
            }
        }
    }
}

struct LiquidGlassTabBarDemo_Previews: PreviewProvider {
    static var previews: some View {
        Group {
            LiquidGlassTabBarDemo()
                .preferredColorScheme(.light)

            LiquidGlassTabBarDemo()
                .preferredColorScheme(.dark)
        }
    }
}
