import Foundation
import GotchAgentProtocol

/// Version of the transport library and its compatible Hub protocol.
public enum GotchAgentClientVersion {
    public static let current = "0.10.0"

    /// Highest hub protocol generation this client speaks.
    public static let protocolVersion = ProtocolVersion.supported
}
