"use strict";
(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __typeError = (msg) => {
    throw TypeError(msg);
  };
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);

  // node_modules/sdp/sdp.js
  var require_sdp = __commonJS({
    "node_modules/sdp/sdp.js"(exports, module) {
      "use strict";
      var SDPUtils2 = {};
      SDPUtils2.generateIdentifier = function() {
        return Math.random().toString(36).substring(2, 12);
      };
      SDPUtils2.localCName = SDPUtils2.generateIdentifier();
      SDPUtils2.splitLines = function(blob) {
        return blob.trim().split("\n").map((line) => line.trim());
      };
      SDPUtils2.splitSections = function(blob) {
        const parts = blob.split("\nm=");
        return parts.map((part, index) => (index > 0 ? "m=" + part : part).trim() + "\r\n");
      };
      SDPUtils2.getDescription = function(blob) {
        const sections = SDPUtils2.splitSections(blob);
        return sections && sections[0];
      };
      SDPUtils2.getMediaSections = function(blob) {
        const sections = SDPUtils2.splitSections(blob);
        sections.shift();
        return sections;
      };
      SDPUtils2.matchPrefix = function(blob, prefix) {
        return SDPUtils2.splitLines(blob).filter((line) => line.indexOf(prefix) === 0);
      };
      SDPUtils2.parseCandidate = function(line) {
        let parts;
        if (line.indexOf("a=candidate:") === 0) {
          parts = line.substring(12).split(" ");
        } else {
          parts = line.substring(10).split(" ");
        }
        const candidate = {
          foundation: parts[0],
          component: { 1: "rtp", 2: "rtcp" }[parts[1]] || parts[1],
          protocol: parts[2].toLowerCase(),
          priority: parseInt(parts[3], 10),
          ip: parts[4],
          address: parts[4],
          // address is an alias for ip.
          port: parseInt(parts[5], 10),
          // skip parts[6] == 'typ'
          type: parts[7]
        };
        for (let i = 8; i < parts.length; i += 2) {
          switch (parts[i]) {
            case "raddr":
              candidate.relatedAddress = parts[i + 1];
              break;
            case "rport":
              candidate.relatedPort = parseInt(parts[i + 1], 10);
              break;
            case "tcptype":
              candidate.tcpType = parts[i + 1];
              break;
            case "ufrag":
              candidate.ufrag = parts[i + 1];
              candidate.usernameFragment = parts[i + 1];
              break;
            default:
              if (candidate[parts[i]] === void 0) {
                candidate[parts[i]] = parts[i + 1];
              }
              break;
          }
        }
        return candidate;
      };
      SDPUtils2.writeCandidate = function(candidate) {
        const sdp2 = [];
        sdp2.push(candidate.foundation);
        const component = candidate.component;
        if (component === "rtp") {
          sdp2.push(1);
        } else if (component === "rtcp") {
          sdp2.push(2);
        } else {
          sdp2.push(component);
        }
        sdp2.push(candidate.protocol.toUpperCase());
        sdp2.push(candidate.priority);
        sdp2.push(candidate.address || candidate.ip);
        sdp2.push(candidate.port);
        const type = candidate.type;
        sdp2.push("typ");
        sdp2.push(type);
        if (type !== "host" && candidate.relatedAddress && candidate.relatedPort !== void 0) {
          sdp2.push("raddr");
          sdp2.push(candidate.relatedAddress);
          sdp2.push("rport");
          sdp2.push(candidate.relatedPort);
        }
        if (candidate.tcpType && candidate.protocol.toLowerCase() === "tcp") {
          sdp2.push("tcptype");
          sdp2.push(candidate.tcpType);
        }
        if (candidate.usernameFragment || candidate.ufrag) {
          sdp2.push("ufrag");
          sdp2.push(candidate.usernameFragment || candidate.ufrag);
        }
        return "candidate:" + sdp2.join(" ");
      };
      SDPUtils2.parseIceOptions = function(line) {
        return line.substring(14).split(" ");
      };
      SDPUtils2.parseRtpMap = function(line) {
        let parts = line.substring(9).split(" ");
        const parsed = {
          payloadType: parseInt(parts.shift(), 10)
          // was: id
        };
        parts = parts[0].split("/");
        parsed.name = parts[0];
        parsed.clockRate = parseInt(parts[1], 10);
        parsed.channels = parts.length === 3 ? parseInt(parts[2], 10) : 1;
        parsed.numChannels = parsed.channels;
        return parsed;
      };
      SDPUtils2.writeRtpMap = function(codec) {
        let pt = codec.payloadType;
        if (codec.preferredPayloadType !== void 0) {
          pt = codec.preferredPayloadType;
        }
        const channels = codec.channels || codec.numChannels || 1;
        return "a=rtpmap:" + pt + " " + codec.name + "/" + codec.clockRate + (channels !== 1 ? "/" + channels : "") + "\r\n";
      };
      SDPUtils2.parseExtmap = function(line) {
        const parts = line.substring(9).split(" ");
        return {
          id: parseInt(parts[0], 10),
          direction: parts[0].indexOf("/") > 0 ? parts[0].split("/")[1] : "sendrecv",
          uri: parts[1],
          attributes: parts.slice(2).join(" ")
        };
      };
      SDPUtils2.writeExtmap = function(headerExtension) {
        return "a=extmap:" + (headerExtension.id || headerExtension.preferredId) + (headerExtension.direction && headerExtension.direction !== "sendrecv" ? "/" + headerExtension.direction : "") + " " + headerExtension.uri + (headerExtension.attributes ? " " + headerExtension.attributes : "") + "\r\n";
      };
      SDPUtils2.parseFmtp = function(line) {
        const parsed = {};
        const parts = line.substring(line.indexOf(" ") + 1).split(";");
        for (let j = 0; j < parts.length; j++) {
          const [key, ...rest] = parts[j].trim().split("=");
          parsed[key.trim()] = rest.length ? rest.join("=") : void 0;
        }
        return parsed;
      };
      SDPUtils2.writeFmtp = function(codec) {
        let line = "";
        let pt = codec.payloadType;
        if (codec.preferredPayloadType !== void 0) {
          pt = codec.preferredPayloadType;
        }
        if (codec.parameters && Object.keys(codec.parameters).length) {
          const params = [];
          Object.keys(codec.parameters).forEach((param) => {
            if (codec.parameters[param] !== void 0) {
              params.push(param + "=" + codec.parameters[param]);
            } else {
              params.push(param);
            }
          });
          line += "a=fmtp:" + pt + " " + params.join(";") + "\r\n";
        }
        return line;
      };
      SDPUtils2.parseRtcpFb = function(line) {
        const parts = line.substring(line.indexOf(" ") + 1).split(" ");
        return {
          type: parts.shift(),
          parameter: parts.join(" ")
        };
      };
      SDPUtils2.writeRtcpFb = function(codec) {
        let lines = "";
        let pt = codec.payloadType;
        if (codec.preferredPayloadType !== void 0) {
          pt = codec.preferredPayloadType;
        }
        if (codec.rtcpFeedback && codec.rtcpFeedback.length) {
          codec.rtcpFeedback.forEach((fb) => {
            lines += "a=rtcp-fb:" + pt + " " + fb.type + (fb.parameter && fb.parameter.length ? " " + fb.parameter : "") + "\r\n";
          });
        }
        return lines;
      };
      SDPUtils2.parseSsrcMedia = function(line) {
        const sp = line.indexOf(" ");
        const parts = {
          ssrc: parseInt(line.substring(7, sp), 10)
        };
        const colon = line.indexOf(":", sp);
        if (colon > -1) {
          parts.attribute = line.substring(sp + 1, colon);
          parts.value = line.substring(colon + 1);
        } else {
          parts.attribute = line.substring(sp + 1);
        }
        return parts;
      };
      SDPUtils2.parseSsrcGroup = function(line) {
        const parts = line.substring(13).split(" ");
        return {
          semantics: parts.shift(),
          ssrcs: parts.map((ssrc) => parseInt(ssrc, 10))
        };
      };
      SDPUtils2.getMid = function(mediaSection) {
        const mid = SDPUtils2.matchPrefix(mediaSection, "a=mid:")[0];
        if (mid) {
          return mid.substring(6);
        }
      };
      SDPUtils2.parseFingerprint = function(line) {
        const parts = line.substring(14).split(" ");
        return {
          algorithm: parts[0].toLowerCase(),
          // algorithm is case-sensitive in Edge.
          value: parts[1].toUpperCase()
          // the definition is upper-case in RFC 4572.
        };
      };
      SDPUtils2.getDtlsParameters = function(mediaSection, sessionpart) {
        const lines = SDPUtils2.matchPrefix(
          mediaSection + sessionpart,
          "a=fingerprint:"
        );
        return {
          role: "auto",
          fingerprints: lines.map(SDPUtils2.parseFingerprint)
        };
      };
      SDPUtils2.writeDtlsParameters = function(params, setupType) {
        let sdp2 = "a=setup:" + setupType + "\r\n";
        params.fingerprints.forEach((fp) => {
          sdp2 += "a=fingerprint:" + fp.algorithm + " " + fp.value + "\r\n";
        });
        return sdp2;
      };
      SDPUtils2.parseCryptoLine = function(line) {
        const parts = line.substring(9).split(" ");
        return {
          tag: parseInt(parts[0], 10),
          cryptoSuite: parts[1],
          keyParams: parts[2],
          sessionParams: parts.slice(3)
        };
      };
      SDPUtils2.writeCryptoLine = function(parameters) {
        return "a=crypto:" + parameters.tag + " " + parameters.cryptoSuite + " " + (typeof parameters.keyParams === "object" ? SDPUtils2.writeCryptoKeyParams(parameters.keyParams) : parameters.keyParams) + (parameters.sessionParams ? " " + parameters.sessionParams.join(" ") : "") + "\r\n";
      };
      SDPUtils2.parseCryptoKeyParams = function(keyParams) {
        if (keyParams.indexOf("inline:") !== 0) {
          return null;
        }
        const parts = keyParams.substring(7).split("|");
        return {
          keyMethod: "inline",
          keySalt: parts[0],
          lifeTime: parts[1],
          mkiValue: parts[2] ? parts[2].split(":")[0] : void 0,
          mkiLength: parts[2] ? parts[2].split(":")[1] : void 0
        };
      };
      SDPUtils2.writeCryptoKeyParams = function(keyParams) {
        return keyParams.keyMethod + ":" + keyParams.keySalt + (keyParams.lifeTime ? "|" + keyParams.lifeTime : "") + (keyParams.mkiValue && keyParams.mkiLength ? "|" + keyParams.mkiValue + ":" + keyParams.mkiLength : "");
      };
      SDPUtils2.getCryptoParameters = function(mediaSection, sessionpart) {
        const lines = SDPUtils2.matchPrefix(
          mediaSection + sessionpart,
          "a=crypto:"
        );
        return lines.map(SDPUtils2.parseCryptoLine);
      };
      SDPUtils2.getIceParameters = function(mediaSection, sessionpart) {
        const ufrag = SDPUtils2.matchPrefix(
          mediaSection + sessionpart,
          "a=ice-ufrag:"
        )[0];
        const pwd = SDPUtils2.matchPrefix(
          mediaSection + sessionpart,
          "a=ice-pwd:"
        )[0];
        if (!(ufrag && pwd)) {
          return null;
        }
        return {
          usernameFragment: ufrag.substring(12),
          password: pwd.substring(10)
        };
      };
      SDPUtils2.writeIceParameters = function(params) {
        let sdp2 = "a=ice-ufrag:" + params.usernameFragment + "\r\na=ice-pwd:" + params.password + "\r\n";
        if (params.iceLite) {
          sdp2 += "a=ice-lite\r\n";
        }
        return sdp2;
      };
      SDPUtils2.parseRtpParameters = function(mediaSection) {
        const description = {
          codecs: [],
          headerExtensions: [],
          fecMechanisms: [],
          rtcp: []
        };
        const lines = SDPUtils2.splitLines(mediaSection);
        const mline = lines[0].split(" ");
        description.profile = mline[2];
        for (let i = 3; i < mline.length; i++) {
          const pt = mline[i];
          const rtpmapline = SDPUtils2.matchPrefix(
            mediaSection,
            "a=rtpmap:" + pt + " "
          )[0];
          if (rtpmapline) {
            const codec = SDPUtils2.parseRtpMap(rtpmapline);
            const fmtps = SDPUtils2.matchPrefix(
              mediaSection,
              "a=fmtp:" + pt + " "
            );
            codec.parameters = fmtps.length ? SDPUtils2.parseFmtp(fmtps[0]) : {};
            codec.rtcpFeedback = SDPUtils2.matchPrefix(
              mediaSection,
              "a=rtcp-fb:" + pt + " "
            ).map(SDPUtils2.parseRtcpFb);
            description.codecs.push(codec);
            switch (codec.name.toUpperCase()) {
              case "RED":
              case "ULPFEC":
                description.fecMechanisms.push(codec.name.toUpperCase());
                break;
              default:
                break;
            }
          }
        }
        SDPUtils2.matchPrefix(mediaSection, "a=extmap:").forEach((line) => {
          description.headerExtensions.push(SDPUtils2.parseExtmap(line));
        });
        const wildcardRtcpFb = SDPUtils2.matchPrefix(mediaSection, "a=rtcp-fb:* ").map(SDPUtils2.parseRtcpFb);
        description.codecs.forEach((codec) => {
          wildcardRtcpFb.forEach((fb) => {
            const duplicate = codec.rtcpFeedback.find((existingFeedback) => {
              return existingFeedback.type === fb.type && existingFeedback.parameter === fb.parameter;
            });
            if (!duplicate) {
              codec.rtcpFeedback.push(fb);
            }
          });
        });
        return description;
      };
      SDPUtils2.writeRtpDescription = function(kind, caps) {
        let sdp2 = "";
        sdp2 += "m=" + kind + " ";
        sdp2 += caps.codecs.length > 0 ? "9" : "0";
        sdp2 += " " + (caps.profile || "UDP/TLS/RTP/SAVPF") + " ";
        sdp2 += caps.codecs.map((codec) => {
          if (codec.preferredPayloadType !== void 0) {
            return codec.preferredPayloadType;
          }
          return codec.payloadType;
        }).join(" ") + "\r\n";
        sdp2 += "c=IN IP4 0.0.0.0\r\n";
        sdp2 += "a=rtcp:9 IN IP4 0.0.0.0\r\n";
        caps.codecs.forEach((codec) => {
          sdp2 += SDPUtils2.writeRtpMap(codec);
          sdp2 += SDPUtils2.writeFmtp(codec);
          sdp2 += SDPUtils2.writeRtcpFb(codec);
        });
        let maxptime = 0;
        caps.codecs.forEach((codec) => {
          if (codec.maxptime > maxptime) {
            maxptime = codec.maxptime;
          }
        });
        if (maxptime > 0) {
          sdp2 += "a=maxptime:" + maxptime + "\r\n";
        }
        if (caps.headerExtensions) {
          caps.headerExtensions.forEach((extension) => {
            sdp2 += SDPUtils2.writeExtmap(extension);
          });
        }
        return sdp2;
      };
      SDPUtils2.parseRtpEncodingParameters = function(mediaSection) {
        const encodingParameters = [];
        const description = SDPUtils2.parseRtpParameters(mediaSection);
        const hasRed = description.fecMechanisms.indexOf("RED") !== -1;
        const hasUlpfec = description.fecMechanisms.indexOf("ULPFEC") !== -1;
        const ssrcs = SDPUtils2.matchPrefix(mediaSection, "a=ssrc:").map((line) => SDPUtils2.parseSsrcMedia(line)).filter((parts) => parts.attribute === "cname");
        const primarySsrc = ssrcs.length > 0 && ssrcs[0].ssrc;
        let secondarySsrc;
        const flows = SDPUtils2.matchPrefix(mediaSection, "a=ssrc-group:FID").map((line) => {
          const parts = line.substring(17).split(" ");
          return parts.map((part) => parseInt(part, 10));
        });
        if (flows.length > 0 && flows[0].length > 1 && flows[0][0] === primarySsrc) {
          secondarySsrc = flows[0][1];
        }
        description.codecs.forEach((codec) => {
          if (codec.name.toUpperCase() === "RTX" && codec.parameters.apt) {
            let encParam = {
              ssrc: primarySsrc,
              codecPayloadType: parseInt(codec.parameters.apt, 10)
            };
            if (primarySsrc && secondarySsrc) {
              encParam.rtx = { ssrc: secondarySsrc };
            }
            encodingParameters.push(encParam);
            if (hasRed) {
              encParam = JSON.parse(JSON.stringify(encParam));
              encParam.fec = {
                ssrc: primarySsrc,
                mechanism: hasUlpfec ? "red+ulpfec" : "red"
              };
              encodingParameters.push(encParam);
            }
          }
        });
        if (encodingParameters.length === 0 && primarySsrc) {
          encodingParameters.push({
            ssrc: primarySsrc
          });
        }
        let bandwidth = SDPUtils2.matchPrefix(mediaSection, "b=");
        if (bandwidth.length) {
          if (bandwidth[0].indexOf("b=TIAS:") === 0) {
            bandwidth = parseInt(bandwidth[0].substring(7), 10);
          } else if (bandwidth[0].indexOf("b=AS:") === 0) {
            bandwidth = parseInt(bandwidth[0].substring(5), 10) * 1e3 * 0.95 - 50 * 40 * 8;
          } else {
            bandwidth = void 0;
          }
          encodingParameters.forEach((params) => {
            params.maxBitrate = bandwidth;
          });
        }
        return encodingParameters;
      };
      SDPUtils2.parseRtcpParameters = function(mediaSection) {
        const rtcpParameters = {};
        const remoteSsrc = SDPUtils2.matchPrefix(mediaSection, "a=ssrc:").map((line) => SDPUtils2.parseSsrcMedia(line)).filter((obj) => obj.attribute === "cname")[0];
        if (remoteSsrc) {
          rtcpParameters.cname = remoteSsrc.value;
          rtcpParameters.ssrc = remoteSsrc.ssrc;
        }
        const rsize = SDPUtils2.matchPrefix(mediaSection, "a=rtcp-rsize");
        rtcpParameters.reducedSize = rsize.length > 0;
        rtcpParameters.compound = rsize.length === 0;
        const mux = SDPUtils2.matchPrefix(mediaSection, "a=rtcp-mux");
        rtcpParameters.mux = mux.length > 0;
        return rtcpParameters;
      };
      SDPUtils2.writeRtcpParameters = function(rtcpParameters) {
        let sdp2 = "";
        if (rtcpParameters.reducedSize) {
          sdp2 += "a=rtcp-rsize\r\n";
        }
        if (rtcpParameters.mux) {
          sdp2 += "a=rtcp-mux\r\n";
        }
        if (rtcpParameters.ssrc !== void 0 && rtcpParameters.cname) {
          sdp2 += "a=ssrc:" + rtcpParameters.ssrc + " cname:" + rtcpParameters.cname + "\r\n";
        }
        return sdp2;
      };
      SDPUtils2.parseMsid = function(mediaSection) {
        let parts;
        const spec = SDPUtils2.matchPrefix(mediaSection, "a=msid:");
        if (spec.length === 1) {
          parts = spec[0].substring(7).split(" ");
          return { stream: parts[0], track: parts[1] };
        }
        const planB = SDPUtils2.matchPrefix(mediaSection, "a=ssrc:").map((line) => SDPUtils2.parseSsrcMedia(line)).filter((msidParts) => msidParts.attribute === "msid");
        if (planB.length > 0) {
          parts = planB[0].value.split(" ");
          return { stream: parts[0], track: parts[1] };
        }
      };
      SDPUtils2.parseSctpDescription = function(mediaSection) {
        const mline = SDPUtils2.parseMLine(mediaSection);
        const maxSizeLine = SDPUtils2.matchPrefix(mediaSection, "a=max-message-size:");
        let maxMessageSize;
        if (maxSizeLine.length > 0) {
          maxMessageSize = parseInt(maxSizeLine[0].substring(19), 10);
        }
        if (isNaN(maxMessageSize)) {
          maxMessageSize = 65536;
        }
        const sctpPort = SDPUtils2.matchPrefix(mediaSection, "a=sctp-port:");
        if (sctpPort.length > 0) {
          return {
            port: parseInt(sctpPort[0].substring(12), 10),
            protocol: mline.fmt,
            maxMessageSize
          };
        }
        const sctpMapLines = SDPUtils2.matchPrefix(mediaSection, "a=sctpmap:");
        if (sctpMapLines.length > 0) {
          const parts = sctpMapLines[0].substring(10).split(" ");
          return {
            port: parseInt(parts[0], 10),
            protocol: parts[1],
            maxMessageSize
          };
        }
      };
      SDPUtils2.writeSctpDescription = function(media, sctp) {
        let output = [];
        if (media.protocol !== "DTLS/SCTP") {
          output = [
            "m=" + media.kind + " 9 " + media.protocol + " " + sctp.protocol + "\r\n",
            "c=IN IP4 0.0.0.0\r\n",
            "a=sctp-port:" + sctp.port + "\r\n"
          ];
        } else {
          output = [
            "m=" + media.kind + " 9 " + media.protocol + " " + sctp.port + "\r\n",
            "c=IN IP4 0.0.0.0\r\n",
            "a=sctpmap:" + sctp.port + " " + sctp.protocol + " 65535\r\n"
          ];
        }
        if (sctp.maxMessageSize !== void 0) {
          output.push("a=max-message-size:" + sctp.maxMessageSize + "\r\n");
        }
        return output.join("");
      };
      SDPUtils2.generateSessionId = function() {
        return Math.random().toString().substr(2, 22);
      };
      SDPUtils2.writeSessionBoilerplate = function(sessId, sessVer, sessUser) {
        let sessionId;
        const version = sessVer !== void 0 ? sessVer : 2;
        if (sessId) {
          sessionId = sessId;
        } else {
          sessionId = SDPUtils2.generateSessionId();
        }
        const user = sessUser || "thisisadapterortc";
        return "v=0\r\no=" + user + " " + sessionId + " " + version + " IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
      };
      SDPUtils2.getDirection = function(mediaSection, sessionpart) {
        const lines = SDPUtils2.splitLines(mediaSection);
        for (let i = 0; i < lines.length; i++) {
          switch (lines[i]) {
            case "a=sendrecv":
            case "a=sendonly":
            case "a=recvonly":
            case "a=inactive":
              return lines[i].substring(2);
            default:
          }
        }
        if (sessionpart) {
          return SDPUtils2.getDirection(sessionpart);
        }
        return "sendrecv";
      };
      SDPUtils2.getKind = function(mediaSection) {
        const lines = SDPUtils2.splitLines(mediaSection);
        const mline = lines[0].split(" ");
        return mline[0].substring(2);
      };
      SDPUtils2.isRejected = function(mediaSection) {
        return mediaSection.split(" ", 2)[1] === "0";
      };
      SDPUtils2.parseMLine = function(mediaSection) {
        const lines = SDPUtils2.splitLines(mediaSection);
        const parts = lines[0].substring(2).split(" ");
        return {
          kind: parts[0],
          port: parseInt(parts[1], 10),
          protocol: parts[2],
          fmt: parts.slice(3).join(" ")
        };
      };
      SDPUtils2.parseOLine = function(mediaSection) {
        const line = SDPUtils2.matchPrefix(mediaSection, "o=")[0];
        const parts = line.substring(2).split(" ");
        return {
          username: parts[0],
          sessionId: parts[1],
          sessionVersion: parseInt(parts[2], 10),
          netType: parts[3],
          addressType: parts[4],
          address: parts[5]
        };
      };
      SDPUtils2.isValidSDP = function(blob) {
        if (typeof blob !== "string" || blob.length === 0) {
          return false;
        }
        const lines = SDPUtils2.splitLines(blob);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].length < 2 || lines[i].charAt(1) !== "=") {
            return false;
          }
        }
        return true;
      };
      if (typeof module === "object") {
        module.exports = SDPUtils2;
      }
    }
  });

  // src/config.ts
  var TOP_COLOR = "#4f6ef7";
  var BOTTOM_COLOR = "#f05a36";
  var TOP_ACTION_COLOR = "#cbd7ff";
  var BOTTOM_ACTION_COLOR = "#ffd2c3";
  var TOP_PLAYER = {
    label: "Top",
    color: TOP_COLOR,
    strongColor: "#3550d8",
    deepColor: "#22359e",
    lightColor: "#98abff",
    actionColor: TOP_ACTION_COLOR,
    actionInk: "#1d2f8a",
    pawns: [
      { row: 0, col: 1, charges: 2 },
      { row: 0, col: 2, charges: 2 },
      { row: 0, col: 3, charges: 2 },
      { row: 0, col: 4, charges: 2 }
    ],
    hand: [
      "charge",
      "attack",
      "split",
      "empower"
    ]
  };
  var BOTTOM_PLAYER = {
    label: "Bottom",
    color: BOTTOM_COLOR,
    strongColor: "#cc3c19",
    deepColor: "#8f260f",
    lightColor: "#ffa082",
    actionColor: BOTTOM_ACTION_COLOR,
    actionInk: "#7a230d",
    pawns: [
      { row: 5, col: 1, charges: 2 },
      { row: 5, col: 2, charges: 2 },
      { row: 5, col: 3, charges: 2 },
      { row: 5, col: 4, charges: 2 }
    ],
    hand: [
      "charge",
      "attack",
      "split",
      "empower"
    ]
  };
  var CONFIG = {
    startingPlayer: "bottom",
    // set to "top" to let the top player open the game
    boardSize: 6,
    players: {
      top: TOP_PLAYER,
      bottom: BOTTOM_PLAYER
    },
    tokens: {
      charge: {
        name: "Charge",
        passive: false,
        description: "Activate with a pawn in line with the token. That pawn gains 2 charges, up to the 6-charge maximum; a pawn already at 6 charges cannot be charged. The token is consumed."
      },
      empower: {
        name: "Empower",
        passive: true,
        description: "Passive. Own pawns in line with the token on its shared board line show a highlighted charge number and add 2 power whenever they fight. Never consumed."
      },
      attack: {
        name: "Attack",
        passive: false,
        description: "Activate with a pawn in line with the token. That pawn attacks an adjacent enemy pawn and both pawns deal damage equal to their own power to the rival pawn. The token is consumed."
      },
      split: {
        name: "Split",
        passive: false,
        description: "Activate with a pawn in line with the token. The pawn splits into two along the board line it shares with the token; the original keeps the larger half. The token is consumed."
      }
    },
    rules: {
      manoeuvresPerTurn: 2,
      chargeTokenGain: 2,
      // Hard d6 cap on a pawn's own charges. Charge gains clamp to it and a
      // maxed pawn cannot activate a Charge token. Empower still adds +2 power
      // in combat, so a maxed empowered pawn fights with power 8.
      maxPawnCharges: 6,
      empowerBonus: 2,
      splitMinCharges: 2,
      // A split token spawns the new pawn along the board line it lines up with:
      //   ACTION_ROW token    -> pawn's column
      //   ACTION_COLUMN token -> pawn's row
      // "action-cell" is kept as an alternate rule that reverses the two axes.
      splitTokenAxis: "aligned"
    },
    zones: {
      // Zones are 2x2 subgrids of the 6x6 board, laid out 3x3.
      size: 2,
      // Base points per zone, row-major: values[zoneRow][zoneCol].
      // Top and bottom rows are 0 by default; raise them to 1 to make all
      // nine zones worth points.
      values: [
        [0, 0, 0],
        [2, 3, 2],
        [0, 0, 0]
      ],
      // Each pawn destroyed in combat adds +1 to its zone, up to this cap
      // above the zone's base value. The bonus lasts the whole game. Zone
      // values also change at end of round: -1 when the zone scores points,
      // +1 when the zone has no pawns, unchanged on an occupied tie.
      killBonusCap: 5,
      // First player to reach this score at end-of-round scoring wins.
      winScore: 20
    },
    theme: {
      background: "#0a101c",
      onColor: "#ffffff",
      surface: "#131c2e",
      surfaceRaised: "#1a253b",
      border: "rgba(255, 255, 255, 0.11)",
      text: "#f6f7fb",
      textMuted: "#9ba8c1",
      textFaint: "#6f7c95",
      cell: "#d9d5cb",
      cellInk: "#1c2434",
      highlight: "#ffd84d",
      highlightInk: "#241c04",
      changedCharge: "#fff07c",
      empoweredCharge: "#a6ffdf",
      danger: "#ff7a7a",
      overlay: "rgba(4, 8, 16, 0.78)",
      shadow: "rgba(0, 0, 0, 0.45)"
    },
    ui: {
      turnBannerMs: 1350,
      computerMoveHighlightMs: 1200,
      toastMs: 2e3,
      combatToastMs: 3400,
      historyLimit: 40,
      maxBoardPx: 460,
      scoringStartDelayMs: 260,
      scoringZoneDelayMs: 80,
      scoringCircleDelayMs: 150,
      scoringZoneHoldMs: 280,
      scoringValueChangeMs: 460,
      scoringFinishDelayMs: 380,
      killBonusPopMs: 620
    }
  };
  function otherPlayer(player) {
    return player === "top" ? "bottom" : "top";
  }
  var AI_CONFIG = {
    label: "Computer",
    maxDepth: 6,
    timeBudgetMs: 900,
    moveDelayMs: 550,
    temperature: 0,
    weights: {
      "charge": 127.2888777747878,
      "pawn": 367.21781352940616,
      "advancement": 12.385061662722013,
      "centerColumn": 3.296382961933229,
      "score": 493.8598210204262,
      "zoneControl": 186.87487808946534,
      "zoneCharge": 25,
      "empowerPower": 29.265046464986497,
      "tokenInHand": {
        "charge": 9.51713797248536,
        "attack": 119.07880006796232,
        "split": 46.99622243370254,
        "empower": 24.743805490509654
      },
      "tokenActive": {
        "charge": 88.43386904582574,
        "attack": 35.31939852273535,
        "split": 120.31600380327085,
        "empower": 9.418040809444182
      },
      "tokenConsumed": {
        "charge": 37.01369370588679,
        "attack": 1.4156792328113124,
        "split": 17.913897462978365,
        "empower": 2.53846083272104
      },
      "tokenAligned": 1.009102862964903
    }
  };

  // src/types.ts
  var PLAYER_IDS = ["top", "bottom"];
  var TOKEN_TYPES = ["charge", "empower", "attack", "split"];

  // src/engine.ts
  function coordKey(coord) {
    return `${coord.row},${coord.col}`;
  }
  function isSameCoord(a, b) {
    return a.row === b.row && a.col === b.col;
  }
  function isInsideBoard(coord, size) {
    return Number.isInteger(coord.row) && Number.isInteger(coord.col) && coord.row >= 0 && coord.row < size && coord.col >= 0 && coord.col < size;
  }
  function isAdjacent(a, b) {
    const rowDistance = Math.abs(a.row - b.row);
    const colDistance = Math.abs(a.col - b.col);
    return Math.max(rowDistance, colDistance) === 1;
  }
  function getActionZone(row, col, size) {
    if (row === -1 && Number.isInteger(col) && col >= 0 && col < size) return "up";
    if (row === size && Number.isInteger(col) && col >= 0 && col < size) return "bottom";
    if (col === -1 && Number.isInteger(row) && row >= 0 && row < size) return "left";
    if (col === size && Number.isInteger(row) && row >= 0 && row < size) return "right";
    return null;
  }
  function getZoneOwner(zone) {
    return zone === "up" || zone === "left" ? "top" : "bottom";
  }
  function getZoneKind(zone) {
    return zone === "up" || zone === "bottom" ? "row" : "col";
  }
  function getAlignedLineAxis(zone) {
    return getZoneKind(zone) === "row" ? "col" : "row";
  }
  function zonesForPlayer(player) {
    return player === "top" ? ["up", "left"] : ["bottom", "right"];
  }
  function actionCellsForZone(zone, size) {
    const cells = [];
    for (let index = 0; index < size; index += 1) {
      if (zone === "up") cells.push({ row: -1, col: index });
      else if (zone === "bottom") cells.push({ row: size, col: index });
      else if (zone === "left") cells.push({ row: index, col: -1 });
      else cells.push({ row: index, col: size });
    }
    return cells;
  }
  function getActionCellsFor(player, config) {
    return zonesForPlayer(player).flatMap((zone) => actionCellsForZone(zone, config.boardSize));
  }
  function isOwnedActionCell(coord, owner, config) {
    const zone = getActionZone(coord.row, coord.col, config.boardSize);
    return zone !== null && getZoneOwner(zone) === owner;
  }
  function getTokenZone(token, config) {
    if (token.location !== "board" || token.row === null || token.col === null) return null;
    return getActionZone(token.row, token.col, config.boardSize);
  }
  function getEffectAxis(token, config, mode2) {
    const zone = getTokenZone(token, config);
    if (zone === null) return null;
    return mode2 === "action-cell" ? getZoneKind(zone) : getAlignedLineAxis(zone);
  }
  function getAdjacentCells(coord, axis, size) {
    const deltas = axis === "row" ? [
      { row: coord.row, col: coord.col - 1 },
      { row: coord.row, col: coord.col + 1 }
    ] : [
      { row: coord.row - 1, col: coord.col },
      { row: coord.row + 1, col: coord.col }
    ];
    return deltas.filter((cell) => isInsideBoard(cell, size));
  }
  function getZoneGridSize(config) {
    const zoneSize = Math.max(1, Math.floor(config.zones.size));
    return Math.ceil(config.boardSize / zoneSize);
  }
  function getZoneCount(config) {
    const grid = getZoneGridSize(config);
    return grid * grid;
  }
  function getBoardZone(row, col, config) {
    if (!isInsideBoard({ row, col }, config.boardSize)) return null;
    const zoneSize = Math.max(1, Math.floor(config.zones.size));
    return { row: Math.floor(row / zoneSize), col: Math.floor(col / zoneSize) };
  }
  function getZoneIndexAt(row, col, config) {
    const zone = getBoardZone(row, col, config);
    if (!zone) return -1;
    return zone.row * getZoneGridSize(config) + zone.col;
  }
  function getZoneCoords(zoneIndex, config) {
    const grid = getZoneGridSize(config);
    if (!Number.isInteger(zoneIndex) || zoneIndex < 0 || zoneIndex >= grid * grid) return null;
    return { row: Math.floor(zoneIndex / grid), col: zoneIndex % grid };
  }
  function getZoneBaseValue(config, zoneRow, zoneCol) {
    return config.zones.values[zoneRow]?.[zoneCol] ?? 0;
  }
  function getZoneValue(state, zoneIndex, config) {
    const coords = getZoneCoords(zoneIndex, config);
    if (!coords) return 0;
    const base = getZoneBaseValue(config, coords.row, coords.col);
    const cap = Math.max(0, config.zones.killBonusCap);
    const bonus = Math.min(Math.max(0, state.zoneBonuses[zoneIndex] ?? 0), cap);
    const offset = state.zoneValueOffsets[zoneIndex] ?? 0;
    return Math.max(0, base + bonus + offset);
  }
  function getZoneChargeTotals(state, zoneIndex, config) {
    const totals = { top: 0, bottom: 0 };
    for (const pawn of state.pawns) {
      if (getZoneIndexAt(pawn.row, pawn.col, config) === zoneIndex) {
        totals[pawn.owner] += pawn.charges;
      }
    }
    return totals;
  }
  function getZonePawnCount(state, zoneIndex, config) {
    let count = 0;
    for (const pawn of state.pawns) {
      if (getZoneIndexAt(pawn.row, pawn.col, config) === zoneIndex) count += 1;
    }
    return count;
  }
  function getZoneController(state, zoneIndex, config) {
    const totals = getZoneChargeTotals(state, zoneIndex, config);
    if (totals.top === totals.bottom) return null;
    return totals.top > totals.bottom ? "top" : "bottom";
  }
  function findPawn(state, pawnId) {
    return state.pawns.find((pawn) => pawn.id === pawnId);
  }
  function findToken(state, tokenId) {
    return state.tokens.find((token) => token.id === tokenId);
  }
  function getPawnAt(state, row, col) {
    return state.pawns.find((pawn) => pawn.row === row && pawn.col === col);
  }
  function getTokenAt(state, row, col) {
    return state.tokens.find(
      (token) => token.location === "board" && token.row === row && token.col === col
    );
  }
  function isFreeBoardCell(state, coord, size) {
    return isInsideBoard(coord, size) && getPawnAt(state, coord.row, coord.col) === void 0;
  }
  function isFreeActionCell(state, coord, size) {
    return getActionZone(coord.row, coord.col, size) !== null && getTokenAt(state, coord.row, coord.col) === void 0;
  }
  function isTokenAlignedWithPawn(token, pawn, config) {
    const zone = getTokenZone(token, config);
    if (zone === null) return false;
    return getZoneKind(zone) === "row" ? pawn.col === token.col : pawn.row === token.row;
  }
  function getAlignedTokensForPawn(state, pawnId, config) {
    const pawn = findPawn(state, pawnId);
    if (!pawn) return [];
    return state.tokens.filter(
      (token) => token.location === "board" && token.owner === pawn.owner && isTokenAlignedWithPawn(token, pawn, config)
    );
  }
  function getChargeGain(pawn, config) {
    const gain = Math.max(0, config.rules.chargeTokenGain);
    const ceiling = Math.max(config.rules.maxPawnCharges, pawn.charges);
    const after = Math.min(pawn.charges + gain, ceiling);
    return Math.max(0, after - pawn.charges);
  }
  function getRegularMoveTargets(state, pawnId, config) {
    const pawn = findPawn(state, pawnId);
    if (!pawn) return [];
    const directions = [
      { row: -1, col: -1 },
      { row: -1, col: 0 },
      { row: -1, col: 1 },
      { row: 0, col: -1 },
      { row: 0, col: 1 },
      { row: 1, col: -1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 }
    ];
    const cells = [];
    const size = config.boardSize;
    for (const direction of directions) {
      let row = pawn.row + direction.row;
      let col = pawn.col + direction.col;
      while (isInsideBoard({ row, col }, size)) {
        if (getPawnAt(state, row, col)) break;
        cells.push({ row, col });
        row += direction.row;
        col += direction.col;
      }
    }
    return cells;
  }
  function getPlacementCells(state, tokenId, config) {
    const token = findToken(state, tokenId);
    if (!token || token.location !== "hand") return [];
    return getActionCellsFor(token.owner, config).filter(
      (cell) => isFreeActionCell(state, cell, config.boardSize)
    );
  }
  function getTokenStepTargets(state, tokenId, config) {
    const token = findToken(state, tokenId);
    const zone = token ? getTokenZone(token, config) : null;
    if (!token || zone === null || token.row === null || token.col === null) return [];
    const candidates = getZoneKind(zone) === "row" ? [
      { row: token.row, col: token.col - 1 },
      { row: token.row, col: token.col + 1 }
    ] : [
      { row: token.row - 1, col: token.col },
      { row: token.row + 1, col: token.col }
    ];
    return candidates.filter((cell) => {
      const destinationZone = getActionZone(cell.row, cell.col, config.boardSize);
      return destinationZone === zone && isFreeActionCell(state, cell, config.boardSize);
    });
  }
  function getSwapTargets(state, tokenId) {
    const token = findToken(state, tokenId);
    if (!token || token.location !== "board") return [];
    return state.tokens.filter(
      (other) => other.location === "board" && other.owner === token.owner && other.id !== token.id
    ).map((other) => other.id);
  }
  function getEmpowerBonus(state, pawn, config) {
    const count = state.tokens.filter(
      (token) => token.location === "board" && token.owner === pawn.owner && token.type === "empower" && isTokenAlignedWithPawn(token, pawn, config)
    ).length;
    return count * config.rules.empowerBonus;
  }
  function getAdjacentEnemies(state, pawn) {
    return state.pawns.filter(
      (other) => other.owner !== pawn.owner && isAdjacent(pawn, other)
    );
  }
  function getActivationTargets(state, pawnId, tokenId, config) {
    const pawn = findPawn(state, pawnId);
    const token = findToken(state, tokenId);
    if (!pawn || !token) return null;
    if (token.location !== "board" || token.owner !== pawn.owner) return null;
    if (token.consumed || token.type === "empower") return null;
    if (!isTokenAlignedWithPawn(token, pawn, config)) return null;
    if (token.type === "charge") {
      return { effect: "charge", tokenId: token.id, axis: null, cells: [], targetPawnIds: [] };
    }
    if (token.type === "attack") {
      return {
        effect: "attack",
        tokenId: token.id,
        axis: null,
        cells: [],
        targetPawnIds: getAdjacentEnemies(state, pawn).map((enemy) => enemy.id)
      };
    }
    const axis = getEffectAxis(token, config, config.rules.splitTokenAxis);
    if (axis === null) return null;
    const cells = pawn.charges >= config.rules.splitMinCharges ? getAdjacentCells(pawn, axis, config.boardSize).filter(
      (cell) => isFreeBoardCell(state, cell, config.boardSize)
    ) : [];
    return { effect: "split", tokenId: token.id, axis, cells, targetPawnIds: [] };
  }
  function hasAnyLegalAction(state, player, config) {
    if (state.winner !== null) return false;
    const ownPawns = state.pawns.filter((pawn) => pawn.owner === player);
    if (ownPawns.length === 0) return false;
    if (state.tokens.some((token) => token.owner === player && token.location === "hand") && getActionCellsFor(player, config).some((cell) => isFreeActionCell(state, cell, config.boardSize))) {
      return true;
    }
    const placedOwn = state.tokens.filter(
      (token) => token.owner === player && token.location === "board"
    );
    if (placedOwn.length >= 2) return true;
    for (const token of placedOwn) {
      if (token.type !== "empower" && token.consumed) return true;
      if (getTokenStepTargets(state, token.id, config).length > 0) return true;
    }
    for (const pawn of ownPawns) {
      if (getRegularMoveTargets(state, pawn.id, config).length > 0) return true;
      for (const token of getAlignedTokensForPawn(state, pawn.id, config)) {
        const preview = getActivationTargets(state, pawn.id, token.id, config);
        if (!preview) continue;
        if (preview.effect === "charge") {
          if (getChargeGain(pawn, config) > 0) return true;
          continue;
        }
        if (preview.effect === "attack" && preview.targetPawnIds.length > 0) return true;
        if (preview.effect === "split" && preview.cells.length > 0) {
          return true;
        }
      }
    }
    return false;
  }
  function createInitialState(config) {
    const state = {
      pawns: [],
      tokens: [],
      currentPlayer: config.startingPlayer,
      manoeuvresLeft: config.rules.manoeuvresPerTurn,
      winner: null,
      changedPawnIds: [],
      nextPawnNumber: 1,
      nextTokenNumber: 1,
      scores: { top: 0, bottom: 0 },
      round: 1,
      zoneBonuses: new Array(getZoneCount(config)).fill(0),
      zoneValueOffsets: new Array(getZoneCount(config)).fill(0)
    };
    let pawnCounter = 0;
    let tokenCounter = 0;
    for (const player of PLAYER_IDS) {
      const playerConfig = config.players[player];
      for (const spec of playerConfig.pawns) {
        pawnCounter += 1;
        state.pawns.push({
          id: `pawn-${player}-${pawnCounter}`,
          owner: player,
          row: spec.row,
          col: spec.col,
          charges: Math.min(spec.charges, config.rules.maxPawnCharges)
        });
      }
      for (const type of playerConfig.hand) {
        tokenCounter += 1;
        state.tokens.push({
          id: `token-${player}-${tokenCounter}`,
          type,
          owner: player,
          location: "hand",
          row: null,
          col: null,
          consumed: false
        });
      }
    }
    state.nextPawnNumber = pawnCounter + 1;
    state.nextTokenNumber = tokenCounter + 1;
    return state;
  }
  function cloneGameState(state) {
    return {
      pawns: state.pawns.map((pawn) => ({ ...pawn })),
      tokens: state.tokens.map((token) => ({ ...token })),
      currentPlayer: state.currentPlayer,
      manoeuvresLeft: state.manoeuvresLeft,
      winner: state.winner,
      changedPawnIds: state.changedPawnIds.slice(),
      nextPawnNumber: state.nextPawnNumber,
      nextTokenNumber: state.nextTokenNumber,
      scores: { top: state.scores.top, bottom: state.scores.bottom },
      round: state.round,
      zoneBonuses: state.zoneBonuses.slice(),
      zoneValueOffsets: state.zoneValueOffsets.slice()
    };
  }
  function fail(error) {
    return { ok: false, error };
  }
  function validateAction(state, action, config) {
    if (state.winner !== null) return fail("The game is already over.");
    if (state.manoeuvresLeft <= 0) return fail("No manoeuvres left this turn.");
    const current = state.currentPlayer;
    const size = config.boardSize;
    switch (action.kind) {
      case "pawnMove": {
        const pawn = findPawn(state, action.pawnId);
        if (!pawn) return fail("Pawn not found.");
        if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
        if (!isInsideBoard(action.to, size)) return fail("Choose a board cell.");
        if (getPawnAt(state, action.to.row, action.to.col)) return fail("That cell is occupied.");
        if (!getRegularMoveTargets(state, pawn.id, config).some((cell) => isSameCoord(cell, action.to))) {
          const rowDistance = Math.abs(pawn.row - action.to.row);
          const colDistance = Math.abs(pawn.col - action.to.col);
          if (rowDistance !== 0 && colDistance !== 0 && rowDistance !== colDistance) {
            return fail("A pawn can only move along a row, column or diagonal.");
          }
          return fail("Another pawn blocks that path.");
        }
        return { ok: true };
      }
      case "tokenActivate": {
        const pawn = findPawn(state, action.pawnId);
        if (!pawn) return fail("Pawn not found.");
        if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
        const token = findToken(state, action.tokenId);
        if (!token) return fail("Token not found.");
        if (token.owner !== current) return fail("That token belongs to the other player.");
        if (token.location !== "board") return fail("That token is still in your hand.");
        if (token.type === "empower") {
          return fail("Empower tokens are passive and cannot be activated.");
        }
        if (token.consumed) return fail("That token is consumed. Flip it first.");
        if (!isTokenAlignedWithPawn(token, pawn, config)) {
          return fail("A token can only be activated by a pawn in line with it.");
        }
        const preview = getActivationTargets(state, pawn.id, token.id, config);
        if (!preview) return fail("That token cannot be activated by this pawn.");
        if (preview.effect === "charge") {
          if (getChargeGain(pawn, config) <= 0) {
            return fail(
              `This pawn already has the maximum ${config.rules.maxPawnCharges} charges.`
            );
          }
          return { ok: true };
        }
        if (preview.effect === "split") {
          if (pawn.charges < config.rules.splitMinCharges) {
            return fail(
              `A pawn needs at least ${config.rules.splitMinCharges} charges to split.`
            );
          }
          if (preview.cells.length === 0) {
            return fail("There is no free adjacent cell in the split direction.");
          }
          const to = action.to;
          if (!to || !preview.cells.some((cell) => isSameCoord(cell, to))) {
            return fail("Choose a free adjacent cell in the split direction.");
          }
          return { ok: true };
        }
        if (preview.effect === "attack") {
          if (preview.targetPawnIds.length === 0) {
            return fail("There is no adjacent enemy pawn to attack.");
          }
          if (!action.targetPawnId || !preview.targetPawnIds.includes(action.targetPawnId)) {
            return fail("Choose an adjacent enemy pawn to attack.");
          }
          return { ok: true };
        }
        return fail("Unknown token effect.");
      }
      case "tokenPlace": {
        const token = findToken(state, action.tokenId);
        if (!token) return fail("Token not found.");
        if (token.owner !== current) return fail("That token belongs to the other player.");
        if (token.location !== "hand") return fail("That token is already on the board.");
        if (!isOwnedActionCell(action.to, current, config)) {
          return fail("You can only place tokens in your own action row or column.");
        }
        if (!isFreeActionCell(state, action.to, size)) {
          return fail("That action cell is already occupied.");
        }
        return { ok: true };
      }
      case "tokenStep": {
        const token = findToken(state, action.tokenId);
        if (!token) return fail("Token not found.");
        if (token.owner !== current) return fail("That token belongs to the other player.");
        const zone = getTokenZone(token, config);
        if (zone === null) return fail("Place the token on the board before moving it.");
        const targets = getTokenStepTargets(state, token.id, config);
        if (targets.some((cell) => isSameCoord(cell, action.to))) return { ok: true };
        const destinationZone = getActionZone(action.to.row, action.to.col, size);
        if (destinationZone === null) return fail("A token must stay on its action row or column.");
        if (destinationZone !== zone) {
          return fail("A token can only move one cell along its own action row or column.");
        }
        if (getTokenAt(state, action.to.row, action.to.col)) {
          return fail("That action cell is occupied.");
        }
        return fail("A token can only move one empty cell along its action line.");
      }
      case "tokenFlip": {
        const token = findToken(state, action.tokenId);
        if (!token) return fail("Token not found.");
        if (token.owner !== current) return fail("That token belongs to the other player.");
        if (token.location !== "board") return fail("That token is still in your hand.");
        if (token.type === "empower") {
          return fail("Empower tokens are passive and have no consumed face.");
        }
        if (!token.consumed) return fail("That token is already active.");
        return { ok: true };
      }
      case "tokenSwap": {
        const first = findToken(state, action.tokenId);
        if (!first) return fail("Token not found.");
        if (first.owner !== current) return fail("That token belongs to the other player.");
        if (first.location !== "board") return fail("Place the token before inverting it.");
        if (action.withTokenId === action.tokenId) {
          return fail("Choose a different token to invert with.");
        }
        const second = findToken(state, action.withTokenId);
        if (!second) return fail("Token not found.");
        if (second.owner !== current) {
          return fail("You can only invert your own action tokens.");
        }
        if (second.location !== "board") return fail("Both tokens must already be on the board.");
        return { ok: true };
      }
    }
    return fail("Unknown manoeuvre.");
  }
  function markChanged(state, pawnId) {
    if (!state.changedPawnIds.includes(pawnId)) state.changedPawnIds.push(pawnId);
  }
  function removePawn(state, pawnId) {
    state.pawns = state.pawns.filter((pawn) => pawn.id !== pawnId);
    state.changedPawnIds = state.changedPawnIds.filter((id) => id !== pawnId);
  }
  function computeWinner(state) {
    const topAlive = state.pawns.some((pawn) => pawn.owner === "top");
    const bottomAlive = state.pawns.some((pawn) => pawn.owner === "bottom");
    if (!topAlive && !bottomAlive) return "draw";
    if (!topAlive) return "bottom";
    if (!bottomAlive) return "top";
    return null;
  }
  function addKillBonus(state, pawn, config) {
    const zoneIndex = getZoneIndexAt(pawn.row, pawn.col, config);
    if (zoneIndex < 0) return;
    const cap = Math.max(0, config.zones.killBonusCap);
    const current = state.zoneBonuses[zoneIndex] ?? 0;
    if (current < cap) state.zoneBonuses[zoneIndex] = current + 1;
  }
  function resolveCombat(state, attacker, defender, config) {
    const attackerBefore = attacker.charges;
    const defenderBefore = defender.charges;
    const attackerBonus = getEmpowerBonus(state, attacker, config);
    const defenderBonus = getEmpowerBonus(state, defender, config);
    const attackerPower = attackerBefore + attackerBonus;
    const defenderPower = defenderBefore + defenderBonus;
    const damageToAttacker = defenderPower;
    const damageToDefender = attackerPower;
    const attackerHurt = damageToAttacker > 0;
    const defenderHurt = damageToDefender > 0;
    if (attackerHurt) attacker.charges -= damageToAttacker;
    if (defenderHurt) defender.charges -= damageToDefender;
    const attackerDestroyed = attackerHurt && attacker.charges <= 0;
    const defenderDestroyed = defenderHurt && defender.charges <= 0;
    const report = {
      attacker: {
        id: attacker.id,
        owner: attacker.owner,
        chargesBefore: attackerBefore,
        empowerBonus: attackerBonus,
        power: attackerPower,
        chargesAfter: attackerDestroyed ? null : Math.max(0, attacker.charges),
        destroyed: attackerDestroyed
      },
      defender: {
        id: defender.id,
        owner: defender.owner,
        chargesBefore: defenderBefore,
        empowerBonus: defenderBonus,
        power: defenderPower,
        chargesAfter: defenderDestroyed ? null : Math.max(0, defender.charges),
        destroyed: defenderDestroyed
      },
      damageToAttacker,
      damageToDefender
    };
    if (attackerHurt) {
      if (attackerDestroyed) {
        addKillBonus(state, attacker, config);
        removePawn(state, attacker.id);
      } else markChanged(state, attacker.id);
    }
    if (defenderHurt) {
      if (defenderDestroyed) {
        addKillBonus(state, defender, config);
        removePawn(state, defender.id);
      } else markChanged(state, defender.id);
    }
    return report;
  }
  function executeAction(next, action, config) {
    let combat = null;
    switch (action.kind) {
      case "pawnMove": {
        const pawn = findPawn(next, action.pawnId);
        if (!pawn) throw new Error("Validated pawn is missing.");
        pawn.row = action.to.row;
        pawn.col = action.to.col;
        break;
      }
      case "tokenActivate": {
        const pawn = findPawn(next, action.pawnId);
        const token = findToken(next, action.tokenId);
        if (!pawn || !token) throw new Error("Validated pieces are missing.");
        if (token.type === "charge") {
          const gain = getChargeGain(pawn, config);
          if (gain > 0) {
            pawn.charges += gain;
            markChanged(next, pawn.id);
          }
          token.consumed = true;
          break;
        }
        if (token.type === "split") {
          const to = action.to;
          if (!to) throw new Error("Split target missing.");
          const half = Math.floor(pawn.charges / 2);
          pawn.charges -= half;
          const newPawn = {
            id: `pawn-${pawn.owner}-${next.nextPawnNumber}`,
            owner: pawn.owner,
            row: to.row,
            col: to.col,
            charges: half
          };
          next.nextPawnNumber += 1;
          next.pawns.push(newPawn);
          markChanged(next, pawn.id);
          markChanged(next, newPawn.id);
          token.consumed = true;
          break;
        }
        if (token.type === "attack") {
          const target = action.targetPawnId ? findPawn(next, action.targetPawnId) : void 0;
          if (!target) throw new Error("Attack target missing.");
          combat = resolveCombat(next, pawn, target, config);
          token.consumed = true;
          break;
        }
        break;
      }
      case "tokenPlace": {
        const token = findToken(next, action.tokenId);
        if (!token) throw new Error("Validated token is missing.");
        token.location = "board";
        token.row = action.to.row;
        token.col = action.to.col;
        token.consumed = false;
        break;
      }
      case "tokenStep": {
        const token = findToken(next, action.tokenId);
        if (!token) throw new Error("Validated token is missing.");
        token.row = action.to.row;
        token.col = action.to.col;
        break;
      }
      case "tokenFlip": {
        const token = findToken(next, action.tokenId);
        if (!token) throw new Error("Validated token is missing.");
        token.consumed = false;
        break;
      }
      case "tokenSwap": {
        const first = findToken(next, action.tokenId);
        const second = findToken(next, action.withTokenId);
        if (!first || !second) throw new Error("Validated tokens are missing.");
        const firstRow = first.row;
        const firstCol = first.col;
        first.row = second.row;
        first.col = second.col;
        second.row = firstRow;
        second.col = firstCol;
        break;
      }
    }
    return { combat };
  }
  function scoreBoardZones(state, config) {
    const grid = getZoneGridSize(config);
    const awards = [];
    for (let zoneRow = 0; zoneRow < grid; zoneRow += 1) {
      for (let zoneCol = 0; zoneCol < grid; zoneCol += 1) {
        const zoneIndex = zoneRow * grid + zoneCol;
        const totals = getZoneChargeTotals(state, zoneIndex, config);
        const pawnCount = getZonePawnCount(state, zoneIndex, config);
        const winner = totals.top === totals.bottom ? null : totals.top > totals.bottom ? "top" : "bottom";
        const points = getZoneValue(state, zoneIndex, config);
        if (winner !== null && points > 0) {
          state.scores[winner] += points;
          state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) - 1;
        } else if (pawnCount === 0) {
          state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) + 1;
        }
        awards.push({
          zoneIndex,
          zoneRow,
          zoneCol,
          winner,
          points,
          topCharges: totals.top,
          bottomCharges: totals.bottom
        });
      }
    }
    return awards;
  }
  function computeScoreWinner(state, config) {
    const threshold = config.zones.winScore;
    const topReached = state.scores.top >= threshold;
    const bottomReached = state.scores.bottom >= threshold;
    if (!topReached && !bottomReached) return null;
    if (topReached && bottomReached) {
      if (state.scores.top === state.scores.bottom) return "draw";
      return state.scores.top > state.scores.bottom ? "top" : "bottom";
    }
    return topReached ? "top" : "bottom";
  }
  function endTurn(state, config, events, reason) {
    const finishedPlayer = state.currentPlayer;
    events.push({ type: "turnEnded", player: finishedPlayer, reason });
    if (finishedPlayer !== config.startingPlayer) {
      const scoresBefore = { top: state.scores.top, bottom: state.scores.bottom };
      const awards = scoreBoardZones(state, config);
      events.push({
        type: "roundScored",
        round: state.round,
        awards,
        scoresBefore,
        scoresAfter: { top: state.scores.top, bottom: state.scores.bottom }
      });
      state.round += 1;
      const scoreWinner = computeScoreWinner(state, config);
      if (scoreWinner !== null) {
        state.winner = scoreWinner;
        events.push(
          scoreWinner === "draw" ? { type: "draw" } : { type: "gameOver", winner: scoreWinner }
        );
        return;
      }
    }
    const nextPlayer = otherPlayer(finishedPlayer);
    if (!hasAnyLegalAction(state, nextPlayer, config)) {
      state.winner = "draw";
      events.push({ type: "draw" });
      return;
    }
    state.currentPlayer = nextPlayer;
    state.manoeuvresLeft = config.rules.manoeuvresPerTurn;
    events.push({ type: "turnStarted", player: nextPlayer });
  }
  function applyAction(state, action, config) {
    const validation = validateAction(state, action, config);
    if (!validation.ok) return validation;
    const next = cloneGameState(state);
    next.changedPawnIds = [];
    const { combat } = executeAction(next, action, config);
    next.manoeuvresLeft = Math.max(0, next.manoeuvresLeft - 1);
    const events = [];
    const winner = computeWinner(next);
    if (winner !== null) {
      next.winner = winner;
      events.push(winner === "draw" ? { type: "draw" } : { type: "gameOver", winner });
      return { ok: true, state: next, events, combat };
    }
    if (next.manoeuvresLeft <= 0) {
      endTurn(next, config, events, "manoeuvresSpent");
    } else if (!hasAnyLegalAction(next, next.currentPlayer, config)) {
      events.push({ type: "autoPassed", player: next.currentPlayer });
      endTurn(next, config, events, "noManoeuvres");
    }
    return { ok: true, state: next, events, combat };
  }

  // src/ai.ts
  var MATE_SCORE = 1e6;
  var MATE_THRESHOLD = MATE_SCORE / 2;
  var INF = MATE_SCORE * 10;
  var TT_SIZE_LIMIT = 2e5;
  var TIMEOUT = /* @__PURE__ */ Symbol("ai-search-timeout");
  function terminalScore(winner, perspective, ply) {
    if (winner === "draw") return 0;
    const score = MATE_SCORE - ply;
    return winner === perspective ? score : -score;
  }
  function sideScore(state, side, config, weights) {
    const size = config.boardSize;
    const colCounts = new Array(size).fill(0);
    const rowCounts = new Array(size).fill(0);
    const empowersByCol = new Array(size).fill(0);
    const empowersByRow = new Array(size).fill(0);
    const zoneCount = getZoneCount(config);
    const ownZoneCharges = new Array(zoneCount).fill(0);
    const enemyZoneCharges = new Array(zoneCount).fill(0);
    for (const pawn of state.pawns) {
      const zoneIndex = getZoneIndexAt(pawn.row, pawn.col, config);
      if (zoneIndex >= 0) {
        if (pawn.owner === side) {
          ownZoneCharges[zoneIndex] = (ownZoneCharges[zoneIndex] ?? 0) + pawn.charges;
        } else {
          enemyZoneCharges[zoneIndex] = (enemyZoneCharges[zoneIndex] ?? 0) + pawn.charges;
        }
      }
      if (pawn.owner !== side) continue;
      colCounts[pawn.col] = (colCounts[pawn.col] ?? 0) + 1;
      rowCounts[pawn.row] = (rowCounts[pawn.row] ?? 0) + 1;
    }
    for (const token of state.tokens) {
      if (token.owner !== side || token.type !== "empower" || token.location !== "board") {
        continue;
      }
      if (token.row === null || token.col === null) continue;
      if (token.row === -1 || token.row === size) {
        empowersByCol[token.col] = (empowersByCol[token.col] ?? 0) + 1;
      } else {
        empowersByRow[token.row] = (empowersByRow[token.row] ?? 0) + 1;
      }
    }
    let score = 0;
    score += (state.scores[side] ?? 0) * weights.score;
    for (let zoneIndex = 0; zoneIndex < zoneCount; zoneIndex += 1) {
      const zoneValue = getZoneValue(state, zoneIndex, config);
      if (zoneValue <= 0) continue;
      const own = ownZoneCharges[zoneIndex] ?? 0;
      const enemy = enemyZoneCharges[zoneIndex] ?? 0;
      score += own * zoneValue * weights.zoneCharge;
      if (own > enemy) score += zoneValue * weights.zoneControl;
    }
    for (const pawn of state.pawns) {
      if (pawn.owner !== side) continue;
      const progress = side === "top" ? pawn.row : size - 1 - pawn.row;
      const centrality = (size - 1 - Math.abs(2 * pawn.col - (size - 1))) / 2;
      const empowerPoints = ((empowersByCol[pawn.col] ?? 0) + (empowersByRow[pawn.row] ?? 0)) * config.rules.empowerBonus;
      score += pawn.charges * weights.charge + weights.pawn + progress * weights.advancement + centrality * weights.centerColumn + empowerPoints * weights.empowerPower;
    }
    for (const token of state.tokens) {
      if (token.owner !== side) continue;
      if (token.location === "hand") {
        score += weights.tokenInHand[token.type];
        continue;
      }
      if (token.type === "empower") {
        score += weights.tokenActive.empower;
        continue;
      }
      if (token.consumed) {
        score += weights.tokenConsumed[token.type];
        continue;
      }
      let aligned = 0;
      if (token.row !== null && token.col !== null) {
        aligned = token.row === -1 || token.row === size ? colCounts[token.col] ?? 0 : rowCounts[token.row] ?? 0;
      }
      score += weights.tokenActive[token.type] + Math.min(aligned, 3) * weights.tokenAligned;
    }
    return score;
  }
  function evaluateState(state, config, perspective = state.currentPlayer, weights = AI_CONFIG.weights) {
    if (state.winner !== null) return terminalScore(state.winner, perspective, 0);
    const score = sideScore(state, perspective, config, weights) - sideScore(state, otherPlayer(perspective), config, weights);
    return score === 0 ? 0 : score;
  }
  function generateLegalMoves(state, config) {
    if (state.winner !== null || state.manoeuvresLeft <= 0) return [];
    const player = state.currentPlayer;
    const ownPawns = state.pawns.filter((pawn) => pawn.owner === player);
    if (ownPawns.length === 0) return [];
    const ownTokens = state.tokens.filter((token) => token.owner === player);
    const moves = [];
    for (const token of ownTokens) {
      if (token.location === "hand") {
        for (const to of getPlacementCells(state, token.id, config)) {
          moves.push({ kind: "tokenPlace", tokenId: token.id, to });
        }
        continue;
      }
      for (const to of getTokenStepTargets(state, token.id, config)) {
        moves.push({ kind: "tokenStep", tokenId: token.id, to });
      }
      if (token.consumed && token.type !== "empower") {
        moves.push({ kind: "tokenFlip", tokenId: token.id });
      }
      for (const otherId of getSwapTargets(state, token.id)) {
        if (token.id < otherId) {
          moves.push({ kind: "tokenSwap", tokenId: token.id, withTokenId: otherId });
        }
      }
    }
    for (const pawn of ownPawns) {
      for (const to of getRegularMoveTargets(state, pawn.id, config)) {
        moves.push({ kind: "pawnMove", pawnId: pawn.id, to });
      }
      for (const token of getAlignedTokensForPawn(state, pawn.id, config)) {
        const preview = getActivationTargets(state, pawn.id, token.id, config);
        if (!preview) continue;
        if (preview.effect === "charge") {
          if (getChargeGain(pawn, config) > 0) {
            moves.push({ kind: "tokenActivate", pawnId: pawn.id, tokenId: token.id });
          }
        } else if (preview.effect === "attack") {
          for (const targetPawnId of preview.targetPawnIds) {
            moves.push({
              kind: "tokenActivate",
              pawnId: pawn.id,
              tokenId: token.id,
              targetPawnId
            });
          }
        } else {
          for (const to of preview.cells) {
            moves.push({ kind: "tokenActivate", pawnId: pawn.id, tokenId: token.id, to });
          }
        }
      }
    }
    return moves;
  }
  function candidateMoves(state, config) {
    const raw = generateLegalMoves(state, config);
    const filtered = [];
    const seenPlacements = /* @__PURE__ */ new Set();
    for (const move of raw) {
      if (move.kind === "tokenPlace") {
        const token = findToken(state, move.tokenId);
        if (!token) continue;
        const key = `${token.type}:${move.to.row},${move.to.col}`;
        if (seenPlacements.has(key)) continue;
        seenPlacements.add(key);
      } else if (move.kind === "tokenSwap") {
        const first = findToken(state, move.tokenId);
        const second = findToken(state, move.withTokenId);
        if (first && second && first.type === second.type && first.consumed === second.consumed) {
          continue;
        }
      }
      filtered.push(move);
    }
    return filtered;
  }
  function stateKey(state) {
    let key = `${state.currentPlayer}|${state.manoeuvresLeft}|${state.round}|${state.scores.top},${state.scores.bottom}|${state.zoneBonuses.join(",")}|${state.zoneValueOffsets.join(",")}|`;
    for (const pawn of state.pawns) {
      key += `${pawn.id}:${pawn.owner}:${pawn.row},${pawn.col},${pawn.charges};`;
    }
    key += "|";
    for (const token of state.tokens) {
      const place = token.location === "hand" ? "h" : `${token.row},${token.col}`;
      key += `${token.id}:${token.type}:${token.owner}:${place}:${token.consumed ? 1 : 0};`;
    }
    return key;
  }
  function moveKey(move) {
    switch (move.kind) {
      case "pawnMove":
        return `pm|${move.pawnId}|${move.to.row},${move.to.col}`;
      case "tokenActivate":
        return `ta|${move.pawnId}|${move.tokenId}|${move.to ? `${move.to.row},${move.to.col}` : ""}|${move.targetPawnId ?? ""}`;
      case "tokenPlace":
        return `tp|${move.tokenId}|${move.to.row},${move.to.col}`;
      case "tokenStep":
        return `ts|${move.tokenId}|${move.to.row},${move.to.col}`;
      case "tokenFlip":
        return `tf|${move.tokenId}`;
      case "tokenSwap":
        return `sw|${move.tokenId}|${move.withTokenId}`;
    }
  }
  function ownPawnsAlignedWithActionCell(state, owner, row, col, config) {
    const size = config.boardSize;
    let count = 0;
    for (const pawn of state.pawns) {
      if (pawn.owner !== owner) continue;
      if (row === -1 || row === size) {
        if (pawn.col === col) count += 1;
      } else if (pawn.row === row) {
        count += 1;
      }
    }
    return count;
  }
  function movePriority(state, move, config) {
    switch (move.kind) {
      case "tokenActivate": {
        const token = findToken(state, move.tokenId);
        if (!token) return 0;
        if (token.type === "attack") return 900;
        if (token.type === "charge") return 800;
        if (token.type === "split") return 650;
        return 100;
      }
      case "tokenPlace": {
        const token = findToken(state, move.tokenId);
        if (!token) return 0;
        const aligned = ownPawnsAlignedWithActionCell(state, token.owner, move.to.row, move.to.col, config);
        const typeBonus = token.type === "empower" ? 60 : token.type === "attack" ? 30 : 0;
        return 200 + Math.min(aligned, 3) * 40 + typeBonus;
      }
      case "tokenFlip":
        return 260;
      case "pawnMove": {
        const pawn = findPawn(state, move.pawnId);
        if (!pawn) return 0;
        const forward = pawn.owner === "top" ? move.to.row - pawn.row : pawn.row - move.to.row;
        return 320 + forward * 25;
      }
      case "tokenStep": {
        const token = findToken(state, move.tokenId);
        if (!token) return 0;
        const newAlignment = ownPawnsAlignedWithActionCell(
          state,
          token.owner,
          move.to.row,
          move.to.col,
          config
        );
        return 120 + Math.min(newAlignment, 2) * 20;
      }
      case "tokenSwap":
        return 40;
    }
  }
  function orderMovesHeuristically(state, moves, ctx, ttMoveKey) {
    const scored = moves.map((move) => ({
      move,
      priority: movePriority(state, move, ctx.config) + (moveKey(move) === ttMoveKey ? 1e5 : 0)
    }));
    scored.sort((a, b) => b.priority - a.priority);
    return scored.map((entry) => entry.move);
  }
  function buildChildren(state, moves, maximizing, ctx, ttMoveKey) {
    const children = [];
    for (const move of moves) {
      const result = applyAction(state, move, ctx.config);
      if (!result.ok) continue;
      children.push({
        move,
        state: result.state,
        staticScore: evaluateState(result.state, ctx.config, ctx.rootSide, ctx.weights)
      });
      if ((children.length & 31) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
    }
    children.sort(
      (a, b) => maximizing ? b.staticScore - a.staticScore : a.staticScore - b.staticScore
    );
    if (ttMoveKey !== null) {
      const index = children.findIndex((child) => moveKey(child.move) === ttMoveKey);
      if (index > 0) {
        const preferred = children.splice(index, 1)[0];
        if (preferred) children.unshift(preferred);
      }
    }
    return children;
  }
  function evaluateNode(state, depthRemaining, alpha, beta, ctx, ply) {
    ctx.nodes += 1;
    if ((ctx.nodes & 63) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
    if (state.winner !== null) return terminalScore(state.winner, ctx.rootSide, ply);
    if (depthRemaining <= 0) {
      return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
    }
    const key = stateKey(state);
    const entry = ctx.tt.get(key);
    let ttMoveKey = null;
    if (entry) {
      if (entry.depth >= depthRemaining) {
        if (entry.flag === "exact") return entry.score;
        if (entry.flag === "lower") {
          if (entry.score > alpha) alpha = entry.score;
        } else if (entry.score < beta) {
          beta = entry.score;
        }
        if (alpha >= beta) return entry.score;
      }
      if (entry.move) ttMoveKey = moveKey(entry.move);
    }
    const maximizing = state.currentPlayer === ctx.rootSide;
    const moves = candidateMoves(state, ctx.config);
    if (moves.length === 0) {
      return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
    }
    if (depthRemaining === 1) {
      const ordered = orderMovesHeuristically(state, moves, ctx, ttMoveKey);
      const alphaBefore2 = alpha;
      const betaBefore2 = beta;
      let best2 = maximizing ? -INF : INF;
      let bestMove2 = null;
      let examined = 0;
      for (const move of ordered) {
        examined += 1;
        if ((examined & 15) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
        const result = applyAction(state, move, ctx.config);
        if (!result.ok) continue;
        const score = result.state.winner !== null ? terminalScore(result.state.winner, ctx.rootSide, ply + 1) : evaluateState(result.state, ctx.config, ctx.rootSide, ctx.weights);
        if (maximizing) {
          if (score > best2) {
            best2 = score;
            bestMove2 = move;
          }
          if (best2 > alpha) alpha = best2;
        } else {
          if (score < best2) {
            best2 = score;
            bestMove2 = move;
          }
          if (best2 < beta) beta = best2;
        }
        if (alpha >= beta) break;
      }
      if (bestMove2 !== null && Math.abs(best2) < MATE_THRESHOLD) {
        const flag = best2 <= alphaBefore2 ? "upper" : best2 >= betaBefore2 ? "lower" : "exact";
        if (ctx.tt.size >= TT_SIZE_LIMIT) ctx.tt.clear();
        ctx.tt.set(key, { depth: depthRemaining, score: best2, flag, move: bestMove2 });
      }
      return best2;
    }
    const children = buildChildren(state, moves, maximizing, ctx, ttMoveKey);
    if (children.length === 0) {
      return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
    }
    const alphaBefore = alpha;
    const betaBefore = beta;
    let best = maximizing ? -INF : INF;
    let bestMove = null;
    for (const child of children) {
      const score = evaluateNode(child.state, depthRemaining - 1, alpha, beta, ctx, ply + 1);
      if (maximizing) {
        if (score > best) {
          best = score;
          bestMove = child.move;
        }
        if (best > alpha) alpha = best;
      } else {
        if (score < best) {
          best = score;
          bestMove = child.move;
        }
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
    }
    if (bestMove !== null && Math.abs(best) < MATE_THRESHOLD) {
      const flag = best <= alphaBefore ? "upper" : best >= betaBefore ? "lower" : "exact";
      if (ctx.tt.size >= TT_SIZE_LIMIT) ctx.tt.clear();
      ctx.tt.set(key, { depth: depthRemaining, score: best, flag, move: bestMove });
    }
    return best;
  }
  function searchRoot(state, depth, ctx, rootKey) {
    const entry = ctx.tt.get(rootKey);
    const ttMoveKey = entry?.move ? moveKey(entry.move) : null;
    const moves = candidateMoves(state, ctx.config);
    const children = buildChildren(state, moves, true, ctx, ttMoveKey);
    if (children.length === 0) return null;
    let bestScore = -INF;
    let bestMove = null;
    const scoredMoves = [];
    for (const child of children) {
      const score = evaluateNode(child.state, depth - 1, -INF, INF, ctx, 1);
      scoredMoves.push({ move: child.move, score });
      if (score > bestScore) {
        bestScore = score;
        bestMove = child.move;
      }
    }
    if (!bestMove) return null;
    if (Math.abs(bestScore) < MATE_THRESHOLD) {
      ctx.tt.set(rootKey, { depth, score: bestScore, flag: "exact", move: bestMove });
    }
    return { moves: scoredMoves, bestMove, bestScore };
  }
  function softmaxProbabilities(scores, temperature) {
    if (scores.length === 0) return [];
    const temp = temperature > 0 ? temperature : 0;
    if (temp === 0) {
      let bestIndex = 0;
      for (let index = 1; index < scores.length; index += 1) {
        if ((scores[index] ?? -Infinity) > (scores[bestIndex] ?? -Infinity)) bestIndex = index;
      }
      return scores.map((_, index) => index === bestIndex ? 1 : 0);
    }
    let maxScore = -Infinity;
    for (const score of scores) {
      if (score > maxScore) maxScore = score;
    }
    const weights = scores.map((score) => Math.exp((score - maxScore) / temp));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (!(total > 0) || !Number.isFinite(total)) {
      return scores.map(() => 1 / scores.length);
    }
    return weights.map((weight) => weight / total);
  }
  function sampleSoftmaxIndex(scores, temperature, rng = Math.random) {
    const probabilities = softmaxProbabilities(scores, temperature);
    if (probabilities.length === 0) return -1;
    const rawRoll = rng();
    const roll = Number.isFinite(rawRoll) ? Math.min(Math.max(rawRoll, 0), 1 - Number.EPSILON) : 0;
    let cumulative = 0;
    let lastPositive = 0;
    for (let index = 0; index < probabilities.length; index += 1) {
      const probability = probabilities[index] ?? 0;
      if (probability > 0) lastPositive = index;
      cumulative += probability;
      if (roll < cumulative) return index;
    }
    return lastPositive;
  }
  function chooseComputerMove(state, config, options = {}) {
    const now = options.now ?? (() => performance.now());
    const started = now();
    const maxDepth = Math.max(1, Math.floor(options.maxDepth ?? AI_CONFIG.maxDepth));
    const budget = Math.max(0, options.timeBudgetMs ?? AI_CONFIG.timeBudgetMs);
    const temperature = options.temperature ?? AI_CONFIG.temperature;
    const rng = options.rng ?? Math.random;
    const weights = options.weights ?? AI_CONFIG.weights;
    const rootSide = state.currentPlayer;
    const rootMoves = state.winner !== null ? [] : candidateMoves(state, config);
    if (rootMoves.length === 0) {
      return {
        move: null,
        score: evaluateState(state, config, rootSide, weights),
        depth: 0,
        nodes: 0,
        elapsedMs: now() - started,
        timedOut: false
      };
    }
    const firstMove = rootMoves[0];
    if (!firstMove) {
      return {
        move: null,
        score: evaluateState(state, config, rootSide, weights),
        depth: 0,
        nodes: 0,
        elapsedMs: now() - started,
        timedOut: false
      };
    }
    const ctx = {
      config,
      weights,
      rootSide,
      deadline: started + budget,
      now,
      nodes: 0,
      tt: /* @__PURE__ */ new Map()
    };
    const rootKey = stateKey(state);
    let bestMove = firstMove;
    let bestScore = -INF;
    let completedDepth = 0;
    let timedOut = false;
    let scoredMoves = null;
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      if (completedDepth > 0 && now() >= ctx.deadline) {
        timedOut = true;
        break;
      }
      try {
        const result = searchRoot(state, depth, ctx, rootKey);
        if (!result) break;
        bestMove = result.bestMove;
        bestScore = result.bestScore;
        scoredMoves = result.moves;
        completedDepth = depth;
        if (bestScore >= MATE_THRESHOLD) break;
      } catch (error) {
        if (error === TIMEOUT) {
          timedOut = true;
          break;
        }
        throw error;
      }
    }
    if (completedDepth === 0) {
      let fallbackScore = -INF;
      const fallbackMoves = [];
      for (const move of rootMoves) {
        const applied = applyAction(state, move, config);
        if (!applied.ok) continue;
        const score = evaluateState(applied.state, config, rootSide, weights);
        fallbackMoves.push({ move, score });
        if (score > fallbackScore) {
          fallbackScore = score;
          bestMove = move;
          bestScore = score;
        }
      }
      if (fallbackMoves.length > 0) scoredMoves = fallbackMoves;
    }
    let chosenMove = bestMove;
    let chosenScore = bestScore;
    if (scoredMoves !== null) {
      const sampledIndex = sampleSoftmaxIndex(
        scoredMoves.map((entry) => entry.score),
        temperature,
        rng
      );
      const chosen = scoredMoves[sampledIndex];
      if (chosen) {
        chosenMove = chosen.move;
        chosenScore = chosen.score;
      }
    }
    return {
      move: chosenMove,
      score: chosenScore,
      depth: completedDepth,
      nodes: ctx.nodes,
      elapsedMs: now() - started,
      timedOut
    };
  }

  // src/icons.ts
  function stroke(inner) {
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
  }
  var ICONS = {
    undo: stroke(
      '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'
    ),
    restart: stroke(
      '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'
    ),
    step: stroke('<path d="m5 19 14-14"/><path d="M9 5h10v10"/>'),
    flip: stroke(
      '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>'
    ),
    swap: stroke(
      '<path d="M4 8h15"/><path d="m15 4 4 4-4 4"/><path d="M20 16H5"/><path d="m9 12-4 4 4 4"/>'
    ),
    trophy: stroke(
      '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'
    ),
    close: stroke('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>')
  };
  var TOKEN_ICONS = {
    charge: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" stroke="none"/></svg>',
    empower: stroke(
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>'
    ),
    attack: stroke(
      '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/>'
    ),
    split: stroke(
      '<rect x="3" y="8" width="8" height="8" rx="2"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/><path d="M11 12h3"/>'
    )
  };

  // node_modules/peerjs-js-binarypack/dist/binarypack.mjs
  var $e8379818650e2442$export$93654d4f2d6cd524 = class {
    constructor() {
      this.encoder = new TextEncoder();
      this._pieces = [];
      this._parts = [];
    }
    append_buffer(data) {
      this.flush();
      this._parts.push(data);
    }
    append(data) {
      this._pieces.push(data);
    }
    flush() {
      if (this._pieces.length > 0) {
        const buf = new Uint8Array(this._pieces);
        this._parts.push(buf);
        this._pieces = [];
      }
    }
    toArrayBuffer() {
      const buffer = [];
      for (const part of this._parts) buffer.push(part);
      return $e8379818650e2442$var$concatArrayBuffers(buffer).buffer;
    }
  };
  function $e8379818650e2442$var$concatArrayBuffers(bufs) {
    let size = 0;
    for (const buf of bufs) size += buf.byteLength;
    const result = new Uint8Array(size);
    let offset = 0;
    for (const buf of bufs) {
      const view = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      result.set(view, offset);
      offset += buf.byteLength;
    }
    return result;
  }
  function $0cfd7828ad59115f$export$417857010dc9287f(data) {
    const unpacker = new $0cfd7828ad59115f$var$Unpacker(data);
    return unpacker.unpack();
  }
  function $0cfd7828ad59115f$export$2a703dbb0cb35339(data) {
    const packer = new $0cfd7828ad59115f$export$b9ec4b114aa40074();
    const res = packer.pack(data);
    if (res instanceof Promise) return res.then(() => packer.getBuffer());
    return packer.getBuffer();
  }
  var $0cfd7828ad59115f$var$Unpacker = class {
    constructor(data) {
      this.index = 0;
      this.dataBuffer = data;
      this.dataView = new Uint8Array(this.dataBuffer);
      this.length = this.dataBuffer.byteLength;
    }
    unpack() {
      const type = this.unpack_uint8();
      if (type < 128) return type;
      else if ((type ^ 224) < 32) return (type ^ 224) - 32;
      let size;
      if ((size = type ^ 160) <= 15) return this.unpack_raw(size);
      else if ((size = type ^ 176) <= 15) return this.unpack_string(size);
      else if ((size = type ^ 144) <= 15) return this.unpack_array(size);
      else if ((size = type ^ 128) <= 15) return this.unpack_map(size);
      switch (type) {
        case 192:
          return null;
        case 193:
          return void 0;
        case 194:
          return false;
        case 195:
          return true;
        case 202:
          return this.unpack_float();
        case 203:
          return this.unpack_double();
        case 204:
          return this.unpack_uint8();
        case 205:
          return this.unpack_uint16();
        case 206:
          return this.unpack_uint32();
        case 207:
          return this.unpack_uint64();
        case 208:
          return this.unpack_int8();
        case 209:
          return this.unpack_int16();
        case 210:
          return this.unpack_int32();
        case 211:
          return this.unpack_int64();
        case 212:
          return void 0;
        case 213:
          return void 0;
        case 214:
          return void 0;
        case 215:
          return void 0;
        case 216:
          size = this.unpack_uint16();
          return this.unpack_string(size);
        case 217:
          size = this.unpack_uint32();
          return this.unpack_string(size);
        case 218:
          size = this.unpack_uint16();
          return this.unpack_raw(size);
        case 219:
          size = this.unpack_uint32();
          return this.unpack_raw(size);
        case 220:
          size = this.unpack_uint16();
          return this.unpack_array(size);
        case 221:
          size = this.unpack_uint32();
          return this.unpack_array(size);
        case 222:
          size = this.unpack_uint16();
          return this.unpack_map(size);
        case 223:
          size = this.unpack_uint32();
          return this.unpack_map(size);
      }
    }
    unpack_uint8() {
      const byte = this.dataView[this.index] & 255;
      this.index++;
      return byte;
    }
    unpack_uint16() {
      const bytes = this.read(2);
      const uint16 = (bytes[0] & 255) * 256 + (bytes[1] & 255);
      this.index += 2;
      return uint16;
    }
    unpack_uint32() {
      const bytes = this.read(4);
      const uint32 = ((bytes[0] * 256 + bytes[1]) * 256 + bytes[2]) * 256 + bytes[3];
      this.index += 4;
      return uint32;
    }
    unpack_uint64() {
      const bytes = this.read(8);
      const uint64 = ((((((bytes[0] * 256 + bytes[1]) * 256 + bytes[2]) * 256 + bytes[3]) * 256 + bytes[4]) * 256 + bytes[5]) * 256 + bytes[6]) * 256 + bytes[7];
      this.index += 8;
      return uint64;
    }
    unpack_int8() {
      const uint8 = this.unpack_uint8();
      return uint8 < 128 ? uint8 : uint8 - 256;
    }
    unpack_int16() {
      const uint16 = this.unpack_uint16();
      return uint16 < 32768 ? uint16 : uint16 - 65536;
    }
    unpack_int32() {
      const uint32 = this.unpack_uint32();
      return uint32 < 2 ** 31 ? uint32 : uint32 - 2 ** 32;
    }
    unpack_int64() {
      const uint64 = this.unpack_uint64();
      return uint64 < 2 ** 63 ? uint64 : uint64 - 2 ** 64;
    }
    unpack_raw(size) {
      if (this.length < this.index + size) throw new Error(`BinaryPackFailure: index is out of range ${this.index} ${size} ${this.length}`);
      const buf = this.dataBuffer.slice(this.index, this.index + size);
      this.index += size;
      return buf;
    }
    unpack_string(size) {
      const bytes = this.read(size);
      let i = 0;
      let str = "";
      let c;
      let code;
      while (i < size) {
        c = bytes[i];
        if (c < 160) {
          code = c;
          i++;
        } else if ((c ^ 192) < 32) {
          code = (c & 31) << 6 | bytes[i + 1] & 63;
          i += 2;
        } else if ((c ^ 224) < 16) {
          code = (c & 15) << 12 | (bytes[i + 1] & 63) << 6 | bytes[i + 2] & 63;
          i += 3;
        } else {
          code = (c & 7) << 18 | (bytes[i + 1] & 63) << 12 | (bytes[i + 2] & 63) << 6 | bytes[i + 3] & 63;
          i += 4;
        }
        str += String.fromCodePoint(code);
      }
      this.index += size;
      return str;
    }
    unpack_array(size) {
      const objects = new Array(size);
      for (let i = 0; i < size; i++) objects[i] = this.unpack();
      return objects;
    }
    unpack_map(size) {
      const map = {};
      for (let i = 0; i < size; i++) {
        const key = this.unpack();
        map[key] = this.unpack();
      }
      return map;
    }
    unpack_float() {
      const uint32 = this.unpack_uint32();
      const sign = uint32 >> 31;
      const exp = (uint32 >> 23 & 255) - 127;
      const fraction = uint32 & 8388607 | 8388608;
      return (sign === 0 ? 1 : -1) * fraction * 2 ** (exp - 23);
    }
    unpack_double() {
      const h32 = this.unpack_uint32();
      const l32 = this.unpack_uint32();
      const sign = h32 >> 31;
      const exp = (h32 >> 20 & 2047) - 1023;
      const hfrac = h32 & 1048575 | 1048576;
      const frac = hfrac * 2 ** (exp - 20) + l32 * 2 ** (exp - 52);
      return (sign === 0 ? 1 : -1) * frac;
    }
    read(length) {
      const j = this.index;
      if (j + length <= this.length) return this.dataView.subarray(j, j + length);
      else throw new Error("BinaryPackFailure: read index out of range");
    }
  };
  var $0cfd7828ad59115f$export$b9ec4b114aa40074 = class {
    getBuffer() {
      return this._bufferBuilder.toArrayBuffer();
    }
    pack(value) {
      if (typeof value === "string") this.pack_string(value);
      else if (typeof value === "number") {
        if (Math.floor(value) === value) this.pack_integer(value);
        else this.pack_double(value);
      } else if (typeof value === "boolean") {
        if (value === true) this._bufferBuilder.append(195);
        else if (value === false) this._bufferBuilder.append(194);
      } else if (value === void 0) this._bufferBuilder.append(192);
      else if (typeof value === "object") {
        if (value === null) this._bufferBuilder.append(192);
        else {
          const constructor = value.constructor;
          if (value instanceof Array) {
            const res = this.pack_array(value);
            if (res instanceof Promise) return res.then(() => this._bufferBuilder.flush());
          } else if (value instanceof ArrayBuffer) this.pack_bin(new Uint8Array(value));
          else if ("BYTES_PER_ELEMENT" in value) {
            const v = value;
            this.pack_bin(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
          } else if (value instanceof Date) this.pack_string(value.toString());
          else if (value instanceof Blob) return value.arrayBuffer().then((buffer) => {
            this.pack_bin(new Uint8Array(buffer));
            this._bufferBuilder.flush();
          });
          else if (constructor == Object || constructor.toString().startsWith("class")) {
            const res = this.pack_object(value);
            if (res instanceof Promise) return res.then(() => this._bufferBuilder.flush());
          } else throw new Error(`Type "${constructor.toString()}" not yet supported`);
        }
      } else throw new Error(`Type "${typeof value}" not yet supported`);
      this._bufferBuilder.flush();
    }
    pack_bin(blob) {
      const length = blob.length;
      if (length <= 15) this.pack_uint8(160 + length);
      else if (length <= 65535) {
        this._bufferBuilder.append(218);
        this.pack_uint16(length);
      } else if (length <= 4294967295) {
        this._bufferBuilder.append(219);
        this.pack_uint32(length);
      } else throw new Error("Invalid length");
      this._bufferBuilder.append_buffer(blob);
    }
    pack_string(str) {
      const encoded = this._textEncoder.encode(str);
      const length = encoded.length;
      if (length <= 15) this.pack_uint8(176 + length);
      else if (length <= 65535) {
        this._bufferBuilder.append(216);
        this.pack_uint16(length);
      } else if (length <= 4294967295) {
        this._bufferBuilder.append(217);
        this.pack_uint32(length);
      } else throw new Error("Invalid length");
      this._bufferBuilder.append_buffer(encoded);
    }
    pack_array(ary) {
      const length = ary.length;
      if (length <= 15) this.pack_uint8(144 + length);
      else if (length <= 65535) {
        this._bufferBuilder.append(220);
        this.pack_uint16(length);
      } else if (length <= 4294967295) {
        this._bufferBuilder.append(221);
        this.pack_uint32(length);
      } else throw new Error("Invalid length");
      const packNext = (index) => {
        if (index < length) {
          const res = this.pack(ary[index]);
          if (res instanceof Promise) return res.then(() => packNext(index + 1));
          return packNext(index + 1);
        }
      };
      return packNext(0);
    }
    pack_integer(num) {
      if (num >= -32 && num <= 127) this._bufferBuilder.append(num & 255);
      else if (num >= 0 && num <= 255) {
        this._bufferBuilder.append(204);
        this.pack_uint8(num);
      } else if (num >= -128 && num <= 127) {
        this._bufferBuilder.append(208);
        this.pack_int8(num);
      } else if (num >= 0 && num <= 65535) {
        this._bufferBuilder.append(205);
        this.pack_uint16(num);
      } else if (num >= -32768 && num <= 32767) {
        this._bufferBuilder.append(209);
        this.pack_int16(num);
      } else if (num >= 0 && num <= 4294967295) {
        this._bufferBuilder.append(206);
        this.pack_uint32(num);
      } else if (num >= -2147483648 && num <= 2147483647) {
        this._bufferBuilder.append(210);
        this.pack_int32(num);
      } else if (num >= -9223372036854776e3 && num <= 9223372036854776e3) {
        this._bufferBuilder.append(211);
        this.pack_int64(num);
      } else if (num >= 0 && num <= 18446744073709552e3) {
        this._bufferBuilder.append(207);
        this.pack_uint64(num);
      } else throw new Error("Invalid integer");
    }
    pack_double(num) {
      let sign = 0;
      if (num < 0) {
        sign = 1;
        num = -num;
      }
      const exp = Math.floor(Math.log(num) / Math.LN2);
      const frac0 = num / 2 ** exp - 1;
      const frac1 = Math.floor(frac0 * 2 ** 52);
      const b32 = 2 ** 32;
      const h32 = sign << 31 | exp + 1023 << 20 | frac1 / b32 & 1048575;
      const l32 = frac1 % b32;
      this._bufferBuilder.append(203);
      this.pack_int32(h32);
      this.pack_int32(l32);
    }
    pack_object(obj) {
      const keys = Object.keys(obj);
      const length = keys.length;
      if (length <= 15) this.pack_uint8(128 + length);
      else if (length <= 65535) {
        this._bufferBuilder.append(222);
        this.pack_uint16(length);
      } else if (length <= 4294967295) {
        this._bufferBuilder.append(223);
        this.pack_uint32(length);
      } else throw new Error("Invalid length");
      const packNext = (index) => {
        if (index < keys.length) {
          const prop = keys[index];
          if (obj.hasOwnProperty(prop)) {
            this.pack(prop);
            const res = this.pack(obj[prop]);
            if (res instanceof Promise) return res.then(() => packNext(index + 1));
          }
          return packNext(index + 1);
        }
      };
      return packNext(0);
    }
    pack_uint8(num) {
      this._bufferBuilder.append(num);
    }
    pack_uint16(num) {
      this._bufferBuilder.append(num >> 8);
      this._bufferBuilder.append(num & 255);
    }
    pack_uint32(num) {
      const n = num & 4294967295;
      this._bufferBuilder.append((n & 4278190080) >>> 24);
      this._bufferBuilder.append((n & 16711680) >>> 16);
      this._bufferBuilder.append((n & 65280) >>> 8);
      this._bufferBuilder.append(n & 255);
    }
    pack_uint64(num) {
      const high = num / 2 ** 32;
      const low = num % 2 ** 32;
      this._bufferBuilder.append((high & 4278190080) >>> 24);
      this._bufferBuilder.append((high & 16711680) >>> 16);
      this._bufferBuilder.append((high & 65280) >>> 8);
      this._bufferBuilder.append(high & 255);
      this._bufferBuilder.append((low & 4278190080) >>> 24);
      this._bufferBuilder.append((low & 16711680) >>> 16);
      this._bufferBuilder.append((low & 65280) >>> 8);
      this._bufferBuilder.append(low & 255);
    }
    pack_int8(num) {
      this._bufferBuilder.append(num & 255);
    }
    pack_int16(num) {
      this._bufferBuilder.append((num & 65280) >> 8);
      this._bufferBuilder.append(num & 255);
    }
    pack_int32(num) {
      this._bufferBuilder.append(num >>> 24 & 255);
      this._bufferBuilder.append((num & 16711680) >>> 16);
      this._bufferBuilder.append((num & 65280) >>> 8);
      this._bufferBuilder.append(num & 255);
    }
    pack_int64(num) {
      const high = Math.floor(num / 2 ** 32);
      const low = num % 2 ** 32;
      this._bufferBuilder.append((high & 4278190080) >>> 24);
      this._bufferBuilder.append((high & 16711680) >>> 16);
      this._bufferBuilder.append((high & 65280) >>> 8);
      this._bufferBuilder.append(high & 255);
      this._bufferBuilder.append((low & 4278190080) >>> 24);
      this._bufferBuilder.append((low & 16711680) >>> 16);
      this._bufferBuilder.append((low & 65280) >>> 8);
      this._bufferBuilder.append(low & 255);
    }
    constructor() {
      this._bufferBuilder = new (0, $e8379818650e2442$export$93654d4f2d6cd524)();
      this._textEncoder = new TextEncoder();
    }
  };

  // node_modules/webrtc-adapter/src/js/utils.js
  var logDisabled_ = true;
  var deprecationWarnings_ = true;
  function extractVersion(uastring, expr, pos) {
    const match = uastring.match(expr);
    return match && match.length >= pos && parseFloat(match[pos], 10);
  }
  function wrapPeerConnectionEvent(window2, eventNameToWrap, wrapper) {
    if (!window2.RTCPeerConnection) {
      return;
    }
    const addEventListener = Object.getOwnPropertyDescriptor(
      EventTarget.prototype,
      "addEventListener"
    );
    if (!addEventListener.writable) {
      log("Unable to polyfill events");
      return;
    }
    const proto = window2.RTCPeerConnection.prototype;
    const nativeAddEventListener = proto.addEventListener;
    proto.addEventListener = function(nativeEventName, cb) {
      if (nativeEventName !== eventNameToWrap) {
        return nativeAddEventListener.apply(this, arguments);
      }
      const wrappedCallback = (e) => {
        const modifiedEvent = wrapper(e);
        if (modifiedEvent) {
          if (cb.handleEvent) {
            cb.handleEvent(modifiedEvent);
          } else {
            cb(modifiedEvent);
          }
        }
      };
      this._eventMap = this._eventMap || {};
      if (!this._eventMap[eventNameToWrap]) {
        this._eventMap[eventNameToWrap] = /* @__PURE__ */ new Map();
      }
      this._eventMap[eventNameToWrap].set(cb, wrappedCallback);
      return nativeAddEventListener.apply(this, [
        nativeEventName,
        wrappedCallback
      ]);
    };
    const nativeRemoveEventListener = proto.removeEventListener;
    proto.removeEventListener = function(nativeEventName, cb) {
      if (nativeEventName !== eventNameToWrap || !this._eventMap || !this._eventMap[eventNameToWrap]) {
        return nativeRemoveEventListener.apply(this, arguments);
      }
      if (!this._eventMap[eventNameToWrap].has(cb)) {
        return nativeRemoveEventListener.apply(this, arguments);
      }
      const unwrappedCb = this._eventMap[eventNameToWrap].get(cb);
      this._eventMap[eventNameToWrap].delete(cb);
      if (this._eventMap[eventNameToWrap].size === 0) {
        delete this._eventMap[eventNameToWrap];
      }
      if (Object.keys(this._eventMap).length === 0) {
        delete this._eventMap;
      }
      return nativeRemoveEventListener.apply(this, [
        nativeEventName,
        unwrappedCb
      ]);
    };
    Object.defineProperty(proto, "on" + eventNameToWrap, {
      get() {
        return this["_on" + eventNameToWrap];
      },
      set(cb) {
        if (this["_on" + eventNameToWrap]) {
          this.removeEventListener(
            eventNameToWrap,
            this["_on" + eventNameToWrap]
          );
          delete this["_on" + eventNameToWrap];
        }
        if (cb) {
          this.addEventListener(
            eventNameToWrap,
            this["_on" + eventNameToWrap] = cb
          );
        }
      },
      enumerable: true,
      configurable: true
    });
  }
  function disableLog(bool) {
    if (typeof bool !== "boolean") {
      return new Error("Argument type: " + typeof bool + ". Please use a boolean.");
    }
    logDisabled_ = bool;
    return bool ? "adapter.js logging disabled" : "adapter.js logging enabled";
  }
  function disableWarnings(bool) {
    if (typeof bool !== "boolean") {
      return new Error("Argument type: " + typeof bool + ". Please use a boolean.");
    }
    deprecationWarnings_ = !bool;
    return "adapter.js deprecation warnings " + (bool ? "disabled" : "enabled");
  }
  function log() {
    if (typeof window === "object") {
      if (logDisabled_) {
        return;
      }
      if (typeof console !== "undefined" && typeof console.log === "function") {
        console.log.apply(console, arguments);
      }
    }
  }
  function deprecated(oldMethod, newMethod) {
    if (!deprecationWarnings_) {
      return;
    }
    console.warn(oldMethod + " is deprecated, please use " + newMethod + " instead.");
  }
  function detectBrowser(window2) {
    const result = { browser: null, version: null };
    if (typeof window2 === "undefined" || !window2.navigator || !window2.navigator.userAgent) {
      result.browser = "Not a browser.";
      return result;
    }
    const { navigator: navigator2 } = window2;
    if (navigator2.userAgentData && navigator2.userAgentData.brands) {
      const chromium = navigator2.userAgentData.brands.find((brand) => {
        return brand.brand === "Chromium";
      });
      if (chromium) {
        const version = parseInt(chromium.version, 10);
        if (version >= 90) {
          return { browser: "chrome", version };
        }
      }
    }
    if (navigator2.mozGetUserMedia) {
      result.browser = "firefox";
      result.version = parseInt(extractVersion(
        navigator2.userAgent,
        /Firefox\/(\d+)\./,
        1
      ));
    } else if (navigator2.webkitGetUserMedia || window2.isSecureContext === false && window2.webkitRTCPeerConnection) {
      result.browser = "chrome";
      result.version = parseInt(extractVersion(
        navigator2.userAgent,
        /Chrom(e|ium)\/(\d+)\./,
        2
      )) || null;
    } else if (window2.RTCPeerConnection && navigator2.userAgent.match(/AppleWebKit\/(\d+)\./)) {
      result.browser = "safari";
      result.version = parseInt(extractVersion(
        navigator2.userAgent,
        /AppleWebKit\/(\d+)\./,
        1
      ));
      result.supportsUnifiedPlan = window2.RTCRtpTransceiver && "currentDirection" in window2.RTCRtpTransceiver.prototype;
      result._safariVersion = extractVersion(
        navigator2.userAgent,
        /Version\/(\d+(\.?\d+))/,
        1
      );
    } else {
      result.browser = "Not a supported browser.";
      return result;
    }
    return result;
  }
  function isObject(val) {
    return Object.prototype.toString.call(val) === "[object Object]";
  }
  function compactObject(data) {
    if (!isObject(data)) {
      return data;
    }
    return Object.keys(data).reduce(function(accumulator, key) {
      const isObj = isObject(data[key]);
      const value = isObj ? compactObject(data[key]) : data[key];
      const isEmptyObject = isObj && !Object.keys(value).length;
      if (value === void 0 || isEmptyObject) {
        return accumulator;
      }
      return Object.assign(accumulator, { [key]: value });
    }, {});
  }
  function walkStats(stats, base, resultSet) {
    if (!base || resultSet.has(base.id)) {
      return;
    }
    resultSet.set(base.id, base);
    Object.keys(base).forEach((name) => {
      if (name.endsWith("Id")) {
        walkStats(stats, stats.get(base[name]), resultSet);
      } else if (name.endsWith("Ids")) {
        base[name].forEach((id) => {
          walkStats(stats, stats.get(id), resultSet);
        });
      }
    });
  }
  function filterStats(result, track, outbound) {
    const streamStatsType = outbound ? "outbound-rtp" : "inbound-rtp";
    const filteredResult = /* @__PURE__ */ new Map();
    if (track === null) {
      return filteredResult;
    }
    const trackStats = [];
    result.forEach((value) => {
      if (value.type === "track" && value.trackIdentifier === track.id) {
        trackStats.push(value);
      }
    });
    trackStats.forEach((trackStat) => {
      result.forEach((stats) => {
        if (stats.type === streamStatsType && stats.trackId === trackStat.id) {
          walkStats(result, stats, filteredResult);
        }
      });
    });
    return filteredResult;
  }

  // node_modules/webrtc-adapter/src/js/chrome/chrome_shim.js
  var chrome_shim_exports = {};
  __export(chrome_shim_exports, {
    fixNegotiationNeeded: () => fixNegotiationNeeded,
    shimAddTrackRemoveTrack: () => shimAddTrackRemoveTrack,
    shimAddTrackRemoveTrackWithNative: () => shimAddTrackRemoveTrackWithNative,
    shimGetSendersWithDtmf: () => shimGetSendersWithDtmf,
    shimGetUserMedia: () => shimGetUserMedia,
    shimMediaStream: () => shimMediaStream,
    shimOnTrack: () => shimOnTrack,
    shimPeerConnection: () => shimPeerConnection,
    shimSenderReceiverGetStats: () => shimSenderReceiverGetStats
  });

  // node_modules/webrtc-adapter/src/js/chrome/getusermedia.js
  var logging = log;
  function shimGetUserMedia(window2, browserDetails) {
    if (browserDetails.version >= 64) {
      return;
    }
    const navigator2 = window2 && window2.navigator;
    if (!navigator2.mediaDevices) {
      return;
    }
    const constraintsToChrome_ = function(c) {
      if (typeof c !== "object" || c.mandatory || c.optional) {
        return c;
      }
      const cc = {};
      Object.keys(c).forEach((key) => {
        if (key === "require" || key === "advanced" || key === "mediaSource") {
          return;
        }
        const r = typeof c[key] === "object" ? c[key] : { ideal: c[key] };
        if (r.exact !== void 0 && typeof r.exact === "number") {
          r.min = r.max = r.exact;
        }
        const oldname_ = function(prefix, name) {
          if (prefix) {
            return prefix + name.charAt(0).toUpperCase() + name.slice(1);
          }
          return name === "deviceId" ? "sourceId" : name;
        };
        if (r.ideal !== void 0) {
          cc.optional = cc.optional || [];
          let oc = {};
          if (typeof r.ideal === "number") {
            oc[oldname_("min", key)] = r.ideal;
            cc.optional.push(oc);
            oc = {};
            oc[oldname_("max", key)] = r.ideal;
            cc.optional.push(oc);
          } else {
            oc[oldname_("", key)] = r.ideal;
            cc.optional.push(oc);
          }
        }
        if (r.exact !== void 0 && typeof r.exact !== "number") {
          cc.mandatory = cc.mandatory || {};
          cc.mandatory[oldname_("", key)] = r.exact;
        } else {
          ["min", "max"].forEach((mix) => {
            if (r[mix] !== void 0) {
              cc.mandatory = cc.mandatory || {};
              cc.mandatory[oldname_(mix, key)] = r[mix];
            }
          });
        }
      });
      if (c.advanced) {
        cc.optional = (cc.optional || []).concat(c.advanced);
      }
      return cc;
    };
    const shimConstraints_ = function(constraints, func) {
      if (browserDetails.version >= 61) {
        return func(constraints);
      }
      constraints = JSON.parse(JSON.stringify(constraints));
      if (constraints && typeof constraints.audio === "object") {
        const remap = function(obj, a, b) {
          if (a in obj && !(b in obj)) {
            obj[b] = obj[a];
            delete obj[a];
          }
        };
        constraints = JSON.parse(JSON.stringify(constraints));
        remap(constraints.audio, "autoGainControl", "googAutoGainControl");
        remap(constraints.audio, "noiseSuppression", "googNoiseSuppression");
        constraints.audio = constraintsToChrome_(constraints.audio);
      }
      if (constraints && typeof constraints.video === "object") {
        let face = constraints.video.facingMode;
        face = face && (typeof face === "object" ? face : { ideal: face });
        const getSupportedFacingModeLies = browserDetails.version < 66;
        if (face && (face.exact === "user" || face.exact === "environment" || face.ideal === "user" || face.ideal === "environment") && !(navigator2.mediaDevices.getSupportedConstraints && navigator2.mediaDevices.getSupportedConstraints().facingMode && !getSupportedFacingModeLies)) {
          delete constraints.video.facingMode;
          let matches;
          if (face.exact === "environment" || face.ideal === "environment") {
            matches = ["back", "rear"];
          } else if (face.exact === "user" || face.ideal === "user") {
            matches = ["front"];
          }
          if (matches) {
            return navigator2.mediaDevices.enumerateDevices().then((devices) => {
              devices = devices.filter((d) => d.kind === "videoinput");
              let dev = devices.find((d) => matches.some((match) => d.label.toLowerCase().includes(match)));
              if (!dev && devices.length && matches.includes("back")) {
                dev = devices[devices.length - 1];
              }
              if (dev) {
                constraints.video.deviceId = face.exact ? { exact: dev.deviceId } : { ideal: dev.deviceId };
              }
              constraints.video = constraintsToChrome_(constraints.video);
              logging("chrome: " + JSON.stringify(constraints));
              return func(constraints);
            });
          }
        }
        constraints.video = constraintsToChrome_(constraints.video);
      }
      logging("chrome: " + JSON.stringify(constraints));
      return func(constraints);
    };
    const shimError_ = function(e) {
      if (browserDetails.version >= 64) {
        return e;
      }
      return {
        name: {
          PermissionDeniedError: "NotAllowedError",
          PermissionDismissedError: "NotAllowedError",
          InvalidStateError: "NotAllowedError",
          DevicesNotFoundError: "NotFoundError",
          ConstraintNotSatisfiedError: "OverconstrainedError",
          TrackStartError: "NotReadableError",
          MediaDeviceFailedDueToShutdown: "NotAllowedError",
          MediaDeviceKillSwitchOn: "NotAllowedError",
          TabCaptureError: "AbortError",
          ScreenCaptureError: "AbortError",
          DeviceCaptureError: "AbortError"
        }[e.name] || e.name,
        message: e.message,
        constraint: e.constraint || e.constraintName,
        toString() {
          return this.name + (this.message && ": ") + this.message;
        }
      };
    };
    const getUserMedia_ = function(constraints, onSuccess, onError) {
      shimConstraints_(constraints, (c) => {
        navigator2.webkitGetUserMedia(c, onSuccess, (e) => {
          if (onError) {
            onError(shimError_(e));
          }
        });
      });
    };
    navigator2.getUserMedia = getUserMedia_.bind(navigator2);
    if (navigator2.mediaDevices.getUserMedia) {
      const origGetUserMedia = navigator2.mediaDevices.getUserMedia.bind(navigator2.mediaDevices);
      navigator2.mediaDevices.getUserMedia = function(cs) {
        return shimConstraints_(cs, (c) => origGetUserMedia(c).then((stream) => {
          if (c.audio && !stream.getAudioTracks().length || c.video && !stream.getVideoTracks().length) {
            stream.getTracks().forEach((track) => {
              track.stop();
            });
            throw new DOMException("", "NotFoundError");
          }
          return stream;
        }, (e) => Promise.reject(shimError_(e))));
      };
    }
  }

  // node_modules/webrtc-adapter/src/js/chrome/chrome_shim.js
  function shimMediaStream(window2) {
    window2.MediaStream = window2.MediaStream || window2.webkitMediaStream;
  }
  function shimOnTrack(window2, browserDetails) {
    if (browserDetails.version > 102) {
      return;
    }
    if (typeof window2 === "object" && window2.RTCPeerConnection && !("ontrack" in window2.RTCPeerConnection.prototype)) {
      Object.defineProperty(window2.RTCPeerConnection.prototype, "ontrack", {
        get() {
          return this._ontrack;
        },
        set(f) {
          if (this._ontrack) {
            this.removeEventListener("track", this._ontrack);
          }
          this.addEventListener("track", this._ontrack = f);
        },
        enumerable: true,
        configurable: true
      });
      const origSetRemoteDescription = window2.RTCPeerConnection.prototype.setRemoteDescription;
      window2.RTCPeerConnection.prototype.setRemoteDescription = function setRemoteDescription() {
        if (!this._ontrackpoly) {
          this._ontrackpoly = (e) => {
            e.stream.addEventListener("addtrack", (te) => {
              let receiver;
              if (window2.RTCPeerConnection.prototype.getReceivers) {
                receiver = this.getReceivers().find((r) => r.track && r.track.id === te.track.id);
              } else {
                receiver = { track: te.track };
              }
              const event = new Event("track");
              event.track = te.track;
              event.receiver = receiver;
              event.transceiver = { receiver };
              event.streams = [e.stream];
              this.dispatchEvent(event);
            });
            e.stream.getTracks().forEach((track) => {
              let receiver;
              if (window2.RTCPeerConnection.prototype.getReceivers) {
                receiver = this.getReceivers().find((r) => r.track && r.track.id === track.id);
              } else {
                receiver = { track };
              }
              const event = new Event("track");
              event.track = track;
              event.receiver = receiver;
              event.transceiver = { receiver };
              event.streams = [e.stream];
              this.dispatchEvent(event);
            });
          };
          this.addEventListener("addstream", this._ontrackpoly);
        }
        return origSetRemoteDescription.apply(this, arguments);
      };
    } else {
      wrapPeerConnectionEvent(window2, "track", (e) => {
        if (!e.transceiver) {
          Object.defineProperty(
            e,
            "transceiver",
            { value: { receiver: e.receiver } }
          );
        }
        return e;
      });
    }
  }
  function shimGetSendersWithDtmf(window2) {
    if (typeof window2 === "object" && window2.RTCPeerConnection && !("getSenders" in window2.RTCPeerConnection.prototype) && "createDTMFSender" in window2.RTCPeerConnection.prototype) {
      const shimSenderWithDtmf = function(pc, track) {
        return {
          track,
          get dtmf() {
            if (this._dtmf === void 0) {
              if (track.kind === "audio") {
                this._dtmf = pc.createDTMFSender(track);
              } else {
                this._dtmf = null;
              }
            }
            return this._dtmf;
          },
          _pc: pc
        };
      };
      if (!window2.RTCPeerConnection.prototype.getSenders) {
        window2.RTCPeerConnection.prototype.getSenders = function getSenders() {
          this._senders = this._senders || [];
          return this._senders.slice();
        };
        const origAddTrack = window2.RTCPeerConnection.prototype.addTrack;
        window2.RTCPeerConnection.prototype.addTrack = function addTrack(track, stream) {
          let sender = origAddTrack.apply(this, arguments);
          if (!sender) {
            sender = shimSenderWithDtmf(this, track);
            this._senders.push(sender);
          }
          return sender;
        };
        const origRemoveTrack = window2.RTCPeerConnection.prototype.removeTrack;
        window2.RTCPeerConnection.prototype.removeTrack = function removeTrack(sender) {
          origRemoveTrack.apply(this, arguments);
          const idx = this._senders.indexOf(sender);
          if (idx !== -1) {
            this._senders.splice(idx, 1);
          }
        };
      }
      const origAddStream = window2.RTCPeerConnection.prototype.addStream;
      window2.RTCPeerConnection.prototype.addStream = function addStream(stream) {
        this._senders = this._senders || [];
        origAddStream.apply(this, [stream]);
        stream.getTracks().forEach((track) => {
          this._senders.push(shimSenderWithDtmf(this, track));
        });
      };
      const origRemoveStream = window2.RTCPeerConnection.prototype.removeStream;
      window2.RTCPeerConnection.prototype.removeStream = function removeStream(stream) {
        this._senders = this._senders || [];
        origRemoveStream.apply(this, [stream]);
        stream.getTracks().forEach((track) => {
          const sender = this._senders.find((s) => s.track === track);
          if (sender) {
            this._senders.splice(this._senders.indexOf(sender), 1);
          }
        });
      };
    } else if (typeof window2 === "object" && window2.RTCPeerConnection && "getSenders" in window2.RTCPeerConnection.prototype && "createDTMFSender" in window2.RTCPeerConnection.prototype && window2.RTCRtpSender && !("dtmf" in window2.RTCRtpSender.prototype)) {
      const origGetSenders = window2.RTCPeerConnection.prototype.getSenders;
      window2.RTCPeerConnection.prototype.getSenders = function getSenders() {
        const senders = origGetSenders.apply(this, []);
        senders.forEach((sender) => sender._pc = this);
        return senders;
      };
      Object.defineProperty(window2.RTCRtpSender.prototype, "dtmf", {
        get() {
          if (this._dtmf === void 0) {
            if (this.track.kind === "audio") {
              this._dtmf = this._pc.createDTMFSender(this.track);
            } else {
              this._dtmf = null;
            }
          }
          return this._dtmf;
        }
      });
    }
  }
  function shimSenderReceiverGetStats(window2, browserDetails) {
    if (browserDetails.version >= 67) {
      return;
    }
    if (!(typeof window2 === "object" && window2.RTCPeerConnection && window2.RTCRtpSender && window2.RTCRtpReceiver)) {
      return;
    }
    if (!("getStats" in window2.RTCRtpSender.prototype)) {
      const origGetSenders = window2.RTCPeerConnection.prototype.getSenders;
      if (origGetSenders) {
        window2.RTCPeerConnection.prototype.getSenders = function getSenders() {
          const senders = origGetSenders.apply(this, []);
          senders.forEach((sender) => sender._pc = this);
          return senders;
        };
      }
      const origAddTrack = window2.RTCPeerConnection.prototype.addTrack;
      if (origAddTrack) {
        window2.RTCPeerConnection.prototype.addTrack = function addTrack() {
          const sender = origAddTrack.apply(this, arguments);
          sender._pc = this;
          return sender;
        };
      }
      window2.RTCRtpSender.prototype.getStats = function getStats() {
        const sender = this;
        return this._pc.getStats().then((result) => (
          /* Note: this will include stats of all senders that
           *   send a track with the same id as sender.track as
           *   it is not possible to identify the RTCRtpSender.
           */
          filterStats(result, sender.track, true)
        ));
      };
    }
    if (!("getStats" in window2.RTCRtpReceiver.prototype)) {
      const origGetReceivers = window2.RTCPeerConnection.prototype.getReceivers;
      if (origGetReceivers) {
        window2.RTCPeerConnection.prototype.getReceivers = function getReceivers() {
          const receivers = origGetReceivers.apply(this, []);
          receivers.forEach((receiver) => receiver._pc = this);
          return receivers;
        };
      }
      wrapPeerConnectionEvent(window2, "track", (e) => {
        e.receiver._pc = e.srcElement;
        return e;
      });
      window2.RTCRtpReceiver.prototype.getStats = function getStats() {
        const receiver = this;
        return this._pc.getStats().then((result) => filterStats(result, receiver.track, false));
      };
    }
    if (!("getStats" in window2.RTCRtpSender.prototype && "getStats" in window2.RTCRtpReceiver.prototype)) {
      return;
    }
    const origGetStats = window2.RTCPeerConnection.prototype.getStats;
    window2.RTCPeerConnection.prototype.getStats = function getStats() {
      if (arguments.length > 0 && arguments[0] instanceof window2.MediaStreamTrack) {
        const track = arguments[0];
        let sender;
        let receiver;
        let err;
        this.getSenders().forEach((s) => {
          if (s.track === track) {
            if (sender) {
              err = true;
            } else {
              sender = s;
            }
          }
        });
        this.getReceivers().forEach((r) => {
          if (r.track === track) {
            if (receiver) {
              err = true;
            } else {
              receiver = r;
            }
          }
          return r.track === track;
        });
        if (err || sender && receiver) {
          return Promise.reject(new DOMException(
            "There are more than one sender or receiver for the track.",
            "InvalidAccessError"
          ));
        } else if (sender) {
          return sender.getStats();
        } else if (receiver) {
          return receiver.getStats();
        }
        return Promise.reject(new DOMException(
          "There is no sender or receiver for the track.",
          "InvalidAccessError"
        ));
      }
      return origGetStats.apply(this, arguments);
    };
  }
  function shimAddTrackRemoveTrackWithNative(window2) {
    window2.RTCPeerConnection.prototype.getLocalStreams = function getLocalStreams() {
      this._shimmedLocalStreams = this._shimmedLocalStreams || {};
      return Object.keys(this._shimmedLocalStreams).map((streamId) => this._shimmedLocalStreams[streamId][0]);
    };
    const origAddTrack = window2.RTCPeerConnection.prototype.addTrack;
    window2.RTCPeerConnection.prototype.addTrack = function addTrack(track, stream) {
      if (!stream) {
        return origAddTrack.apply(this, arguments);
      }
      this._shimmedLocalStreams = this._shimmedLocalStreams || {};
      const sender = origAddTrack.apply(this, arguments);
      if (!this._shimmedLocalStreams[stream.id]) {
        this._shimmedLocalStreams[stream.id] = [stream, sender];
      } else if (this._shimmedLocalStreams[stream.id].indexOf(sender) === -1) {
        this._shimmedLocalStreams[stream.id].push(sender);
      }
      return sender;
    };
    const origAddStream = window2.RTCPeerConnection.prototype.addStream;
    window2.RTCPeerConnection.prototype.addStream = function addStream(stream) {
      this._shimmedLocalStreams = this._shimmedLocalStreams || {};
      stream.getTracks().forEach((track) => {
        const alreadyExists = this.getSenders().find((s) => s.track === track);
        if (alreadyExists) {
          throw new DOMException(
            "Track already exists.",
            "InvalidAccessError"
          );
        }
      });
      const existingSenders = this.getSenders();
      origAddStream.apply(this, arguments);
      const newSenders = this.getSenders().filter((newSender) => existingSenders.indexOf(newSender) === -1);
      this._shimmedLocalStreams[stream.id] = [stream].concat(newSenders);
    };
    const origRemoveStream = window2.RTCPeerConnection.prototype.removeStream;
    window2.RTCPeerConnection.prototype.removeStream = function removeStream(stream) {
      this._shimmedLocalStreams = this._shimmedLocalStreams || {};
      delete this._shimmedLocalStreams[stream.id];
      return origRemoveStream.apply(this, arguments);
    };
    const origRemoveTrack = window2.RTCPeerConnection.prototype.removeTrack;
    window2.RTCPeerConnection.prototype.removeTrack = function removeTrack(sender) {
      this._shimmedLocalStreams = this._shimmedLocalStreams || {};
      if (sender) {
        Object.keys(this._shimmedLocalStreams).forEach((streamId) => {
          const idx = this._shimmedLocalStreams[streamId].indexOf(sender);
          if (idx !== -1) {
            this._shimmedLocalStreams[streamId].splice(idx, 1);
          }
          if (this._shimmedLocalStreams[streamId].length === 1) {
            delete this._shimmedLocalStreams[streamId];
          }
        });
      }
      return origRemoveTrack.apply(this, arguments);
    };
  }
  function shimAddTrackRemoveTrack(window2, browserDetails) {
    if (!window2.RTCPeerConnection) {
      return;
    }
    if (window2.RTCPeerConnection.prototype.addTrack && browserDetails.version >= 65) {
      return shimAddTrackRemoveTrackWithNative(window2);
    }
    const origGetLocalStreams = window2.RTCPeerConnection.prototype.getLocalStreams;
    window2.RTCPeerConnection.prototype.getLocalStreams = function getLocalStreams() {
      const nativeStreams = origGetLocalStreams.apply(this);
      this._reverseStreams = this._reverseStreams || {};
      return nativeStreams.map((stream) => this._reverseStreams[stream.id]);
    };
    const origAddStream = window2.RTCPeerConnection.prototype.addStream;
    window2.RTCPeerConnection.prototype.addStream = function addStream(stream) {
      this._streams = this._streams || {};
      this._reverseStreams = this._reverseStreams || {};
      stream.getTracks().forEach((track) => {
        const alreadyExists = this.getSenders().find((s) => s.track === track);
        if (alreadyExists) {
          throw new DOMException(
            "Track already exists.",
            "InvalidAccessError"
          );
        }
      });
      if (!this._reverseStreams[stream.id]) {
        const newStream = new window2.MediaStream(stream.getTracks());
        this._streams[stream.id] = newStream;
        this._reverseStreams[newStream.id] = stream;
        stream = newStream;
      }
      origAddStream.apply(this, [stream]);
    };
    const origRemoveStream = window2.RTCPeerConnection.prototype.removeStream;
    window2.RTCPeerConnection.prototype.removeStream = function removeStream(stream) {
      this._streams = this._streams || {};
      this._reverseStreams = this._reverseStreams || {};
      origRemoveStream.apply(this, [this._streams[stream.id] || stream]);
      delete this._reverseStreams[this._streams[stream.id] ? this._streams[stream.id].id : stream.id];
      delete this._streams[stream.id];
    };
    window2.RTCPeerConnection.prototype.addTrack = function addTrack(track, stream) {
      if (this.signalingState === "closed") {
        throw new DOMException(
          "The RTCPeerConnection's signalingState is 'closed'.",
          "InvalidStateError"
        );
      }
      const streams = [].slice.call(arguments, 1);
      if (streams.length !== 1 || !streams[0].getTracks().find((t) => t === track)) {
        throw new DOMException(
          "The adapter.js addTrack polyfill only supports a single  stream which is associated with the specified track.",
          "NotSupportedError"
        );
      }
      const alreadyExists = this.getSenders().find((s) => s.track === track);
      if (alreadyExists) {
        throw new DOMException(
          "Track already exists.",
          "InvalidAccessError"
        );
      }
      this._streams = this._streams || {};
      this._reverseStreams = this._reverseStreams || {};
      const oldStream = this._streams[stream.id];
      if (oldStream) {
        oldStream.addTrack(track);
        Promise.resolve().then(() => {
          this.dispatchEvent(new Event("negotiationneeded"));
        });
      } else {
        const newStream = new window2.MediaStream([track]);
        this._streams[stream.id] = newStream;
        this._reverseStreams[newStream.id] = stream;
        this.addStream(newStream);
      }
      return this.getSenders().find((s) => s.track === track);
    };
    function replaceInternalStreamId(pc, description) {
      let sdp2 = description.sdp;
      Object.keys(pc._reverseStreams || []).forEach((internalId) => {
        const externalStream = pc._reverseStreams[internalId];
        const internalStream = pc._streams[externalStream.id];
        sdp2 = sdp2.replace(
          new RegExp(internalStream.id, "g"),
          externalStream.id
        );
      });
      return new RTCSessionDescription({
        type: description.type,
        sdp: sdp2
      });
    }
    function replaceExternalStreamId(pc, description) {
      let sdp2 = description.sdp;
      Object.keys(pc._reverseStreams || []).forEach((internalId) => {
        const externalStream = pc._reverseStreams[internalId];
        const internalStream = pc._streams[externalStream.id];
        sdp2 = sdp2.replace(
          new RegExp(externalStream.id, "g"),
          internalStream.id
        );
      });
      return new RTCSessionDescription({
        type: description.type,
        sdp: sdp2
      });
    }
    ["createOffer", "createAnswer"].forEach(function(method) {
      const nativeMethod = window2.RTCPeerConnection.prototype[method];
      const methodObj = { [method]() {
        const args = arguments;
        const isLegacyCall = arguments.length && typeof arguments[0] === "function";
        if (isLegacyCall) {
          return nativeMethod.apply(this, [
            (description) => {
              const desc = replaceInternalStreamId(this, description);
              args[0].apply(null, [desc]);
            },
            (err) => {
              if (args[1]) {
                args[1].apply(null, err);
              }
            },
            arguments[2]
          ]);
        }
        return nativeMethod.apply(this, arguments).then((description) => replaceInternalStreamId(this, description));
      } };
      window2.RTCPeerConnection.prototype[method] = methodObj[method];
    });
    const origSetLocalDescription = window2.RTCPeerConnection.prototype.setLocalDescription;
    window2.RTCPeerConnection.prototype.setLocalDescription = function setLocalDescription() {
      if (!arguments.length || !arguments[0].type) {
        return origSetLocalDescription.apply(this, arguments);
      }
      arguments[0] = replaceExternalStreamId(this, arguments[0]);
      return origSetLocalDescription.apply(this, arguments);
    };
    const origLocalDescription = Object.getOwnPropertyDescriptor(
      window2.RTCPeerConnection.prototype,
      "localDescription"
    );
    Object.defineProperty(
      window2.RTCPeerConnection.prototype,
      "localDescription",
      {
        get() {
          const description = origLocalDescription.get.apply(this);
          if (description.type === "") {
            return description;
          }
          return replaceInternalStreamId(this, description);
        }
      }
    );
    window2.RTCPeerConnection.prototype.removeTrack = function removeTrack(sender) {
      if (this.signalingState === "closed") {
        throw new DOMException(
          "The RTCPeerConnection's signalingState is 'closed'.",
          "InvalidStateError"
        );
      }
      if (!sender._pc) {
        throw new DOMException("Argument 1 of RTCPeerConnection.removeTrack does not implement interface RTCRtpSender.", "TypeError");
      }
      const isLocal = sender._pc === this;
      if (!isLocal) {
        throw new DOMException(
          "Sender was not created by this connection.",
          "InvalidAccessError"
        );
      }
      this._streams = this._streams || {};
      let stream;
      Object.keys(this._streams).forEach((streamid) => {
        const hasTrack = this._streams[streamid].getTracks().find((track) => sender.track === track);
        if (hasTrack) {
          stream = this._streams[streamid];
        }
      });
      if (stream) {
        if (stream.getTracks().length === 1) {
          this.removeStream(this._reverseStreams[stream.id]);
        } else {
          stream.removeTrack(sender.track);
        }
        this.dispatchEvent(new Event("negotiationneeded"));
      }
    };
  }
  function shimPeerConnection(window2, browserDetails) {
    if (!window2.RTCPeerConnection && window2.webkitRTCPeerConnection) {
      window2.RTCPeerConnection = window2.webkitRTCPeerConnection;
    }
    if (!window2.RTCPeerConnection) {
      return;
    }
    if (browserDetails.version < 53) {
      ["setLocalDescription", "setRemoteDescription", "addIceCandidate"].forEach(function(method) {
        const nativeMethod = window2.RTCPeerConnection.prototype[method];
        const methodObj = { [method]() {
          arguments[0] = new (method === "addIceCandidate" ? window2.RTCIceCandidate : window2.RTCSessionDescription)(arguments[0]);
          return nativeMethod.apply(this, arguments);
        } };
        window2.RTCPeerConnection.prototype[method] = methodObj[method];
      });
    }
  }
  function fixNegotiationNeeded(window2, browserDetails) {
    if (browserDetails.version > 102) {
      return;
    }
    wrapPeerConnectionEvent(window2, "negotiationneeded", (e) => {
      const pc = e.target;
      if (browserDetails.version < 72 || pc.getConfiguration && pc.getConfiguration().sdpSemantics === "plan-b") {
        if (pc.signalingState !== "stable") {
          return;
        }
      }
      return e;
    });
  }

  // node_modules/webrtc-adapter/src/js/firefox/firefox_shim.js
  var firefox_shim_exports = {};
  __export(firefox_shim_exports, {
    shimAddTransceiver: () => shimAddTransceiver,
    shimCreateAnswer: () => shimCreateAnswer,
    shimCreateOffer: () => shimCreateOffer,
    shimGetDisplayMedia: () => shimGetDisplayMedia,
    shimGetParameters: () => shimGetParameters,
    shimGetStats: () => shimGetStats,
    shimGetUserMedia: () => shimGetUserMedia2,
    shimOnTrack: () => shimOnTrack2,
    shimPeerConnection: () => shimPeerConnection2,
    shimRTCDataChannel: () => shimRTCDataChannel,
    shimReceiverGetStats: () => shimReceiverGetStats,
    shimRemoveStream: () => shimRemoveStream,
    shimSenderGetStats: () => shimSenderGetStats
  });

  // node_modules/webrtc-adapter/src/js/firefox/getusermedia.js
  function shimGetUserMedia2(window2, browserDetails) {
    const navigator2 = window2 && window2.navigator;
    if (!navigator2.mediaDevices) {
      return;
    }
    const MediaStreamTrack = window2 && window2.MediaStreamTrack;
    navigator2.getUserMedia = function(constraints, onSuccess, onError) {
      deprecated(
        "navigator.getUserMedia",
        "navigator.mediaDevices.getUserMedia"
      );
      navigator2.mediaDevices.getUserMedia(constraints).then(onSuccess, onError);
    };
    if (!(browserDetails.version > 55 && "autoGainControl" in navigator2.mediaDevices.getSupportedConstraints())) {
      const remap = function(obj, a, b) {
        if (a in obj && !(b in obj)) {
          obj[b] = obj[a];
          delete obj[a];
        }
      };
      const nativeGetUserMedia = navigator2.mediaDevices.getUserMedia.bind(navigator2.mediaDevices);
      navigator2.mediaDevices.getUserMedia = function(c) {
        if (typeof c === "object" && typeof c.audio === "object") {
          c = JSON.parse(JSON.stringify(c));
          remap(c.audio, "autoGainControl", "mozAutoGainControl");
          remap(c.audio, "noiseSuppression", "mozNoiseSuppression");
        }
        return nativeGetUserMedia(c);
      };
      if (MediaStreamTrack && MediaStreamTrack.prototype.getSettings) {
        const nativeGetSettings = MediaStreamTrack.prototype.getSettings;
        MediaStreamTrack.prototype.getSettings = function() {
          const obj = nativeGetSettings.apply(this, arguments);
          remap(obj, "mozAutoGainControl", "autoGainControl");
          remap(obj, "mozNoiseSuppression", "noiseSuppression");
          return obj;
        };
      }
      if (MediaStreamTrack && MediaStreamTrack.prototype.applyConstraints) {
        const nativeApplyConstraints = MediaStreamTrack.prototype.applyConstraints;
        MediaStreamTrack.prototype.applyConstraints = function(c) {
          if (this.kind === "audio" && typeof c === "object") {
            c = JSON.parse(JSON.stringify(c));
            remap(c, "autoGainControl", "mozAutoGainControl");
            remap(c, "noiseSuppression", "mozNoiseSuppression");
          }
          return nativeApplyConstraints.apply(this, [c]);
        };
      }
    }
  }

  // node_modules/webrtc-adapter/src/js/firefox/getdisplaymedia.js
  function shimGetDisplayMedia(window2, preferredMediaSource) {
    if (!window2.navigator.mediaDevices) {
      return;
    }
    if (window2.navigator.mediaDevices && "getDisplayMedia" in window2.navigator.mediaDevices) {
      return;
    }
    window2.navigator.mediaDevices.getDisplayMedia = function getDisplayMedia(constraints) {
      if (!(constraints && constraints.video)) {
        const err = new DOMException("getDisplayMedia without video constraints is undefined");
        err.name = "NotFoundError";
        err.code = 8;
        return Promise.reject(err);
      }
      if (constraints.video === true) {
        constraints.video = { mediaSource: preferredMediaSource };
      } else {
        constraints.video.mediaSource = preferredMediaSource;
      }
      return window2.navigator.mediaDevices.getUserMedia(constraints);
    };
  }

  // node_modules/webrtc-adapter/src/js/firefox/firefox_shim.js
  function shimOnTrack2(window2) {
    if (typeof window2 === "object" && window2.RTCTrackEvent && "receiver" in window2.RTCTrackEvent.prototype && !("transceiver" in window2.RTCTrackEvent.prototype)) {
      Object.defineProperty(window2.RTCTrackEvent.prototype, "transceiver", {
        get() {
          return { receiver: this.receiver };
        }
      });
    }
  }
  function shimPeerConnection2(window2, browserDetails) {
    if (typeof window2 !== "object" || !(window2.RTCPeerConnection || window2.mozRTCPeerConnection)) {
      return;
    }
    if (!window2.RTCPeerConnection && window2.mozRTCPeerConnection) {
      window2.RTCPeerConnection = window2.mozRTCPeerConnection;
    }
    if (browserDetails.version < 53) {
      ["setLocalDescription", "setRemoteDescription", "addIceCandidate"].forEach(function(method) {
        const nativeMethod = window2.RTCPeerConnection.prototype[method];
        const methodObj = { [method]() {
          arguments[0] = new (method === "addIceCandidate" ? window2.RTCIceCandidate : window2.RTCSessionDescription)(arguments[0]);
          return nativeMethod.apply(this, arguments);
        } };
        window2.RTCPeerConnection.prototype[method] = methodObj[method];
      });
    }
  }
  function shimGetStats(window2, browserDetails) {
    if (typeof window2 !== "object" || !(window2.RTCPeerConnection || window2.mozRTCPeerConnection)) {
      return;
    }
    if (browserDetails.version >= 151) {
      return;
    }
    const modernStatsTypes = {
      inboundrtp: "inbound-rtp",
      outboundrtp: "outbound-rtp",
      candidatepair: "candidate-pair",
      localcandidate: "local-candidate",
      remotecandidate: "remote-candidate"
    };
    const nativeGetStats = window2.RTCPeerConnection.prototype.getStats;
    window2.RTCPeerConnection.prototype.getStats = function getStats() {
      const [selector, onSucc, onErr] = arguments;
      if (this.signalingState === "closed") {
        return Promise.resolve(/* @__PURE__ */ new Map());
      }
      return nativeGetStats.apply(this, [selector || null]).then((stats) => {
        if (browserDetails.version < 53 && !onSucc) {
          try {
            stats.forEach((stat) => {
              stat.type = modernStatsTypes[stat.type] || stat.type;
            });
          } catch (e) {
            if (e.name !== "TypeError") {
              throw e;
            }
            stats.forEach((stat, i) => {
              stats.set(i, Object.assign({}, stat, {
                type: modernStatsTypes[stat.type] || stat.type
              }));
            });
          }
        }
        return stats;
      }).then(onSucc, onErr);
    };
  }
  function shimSenderGetStats(window2) {
    if (!(typeof window2 === "object" && window2.RTCPeerConnection && window2.RTCRtpSender)) {
      return;
    }
    if (window2.RTCRtpSender && "getStats" in window2.RTCRtpSender.prototype) {
      return;
    }
    const origGetSenders = window2.RTCPeerConnection.prototype.getSenders;
    if (origGetSenders) {
      window2.RTCPeerConnection.prototype.getSenders = function getSenders() {
        const senders = origGetSenders.apply(this, []);
        senders.forEach((sender) => sender._pc = this);
        return senders;
      };
    }
    const origAddTrack = window2.RTCPeerConnection.prototype.addTrack;
    if (origAddTrack) {
      window2.RTCPeerConnection.prototype.addTrack = function addTrack() {
        const sender = origAddTrack.apply(this, arguments);
        sender._pc = this;
        return sender;
      };
    }
    window2.RTCRtpSender.prototype.getStats = function getStats() {
      return this.track ? this._pc.getStats(this.track) : Promise.resolve(/* @__PURE__ */ new Map());
    };
  }
  function shimReceiverGetStats(window2) {
    if (!(typeof window2 === "object" && window2.RTCPeerConnection && window2.RTCRtpSender)) {
      return;
    }
    if (window2.RTCRtpSender && "getStats" in window2.RTCRtpReceiver.prototype) {
      return;
    }
    const origGetReceivers = window2.RTCPeerConnection.prototype.getReceivers;
    if (origGetReceivers) {
      window2.RTCPeerConnection.prototype.getReceivers = function getReceivers() {
        const receivers = origGetReceivers.apply(this, []);
        receivers.forEach((receiver) => receiver._pc = this);
        return receivers;
      };
    }
    wrapPeerConnectionEvent(window2, "track", (e) => {
      e.receiver._pc = e.srcElement;
      return e;
    });
    window2.RTCRtpReceiver.prototype.getStats = function getStats() {
      return this._pc.getStats(this.track);
    };
  }
  function shimRemoveStream(window2) {
    if (!window2.RTCPeerConnection || "removeStream" in window2.RTCPeerConnection.prototype) {
      return;
    }
    window2.RTCPeerConnection.prototype.removeStream = function removeStream(stream) {
      deprecated("removeStream", "removeTrack");
      this.getSenders().forEach((sender) => {
        if (sender.track && stream.getTracks().includes(sender.track)) {
          this.removeTrack(sender);
        }
      });
    };
  }
  function shimRTCDataChannel(window2) {
    if (window2.DataChannel && !window2.RTCDataChannel) {
      window2.RTCDataChannel = window2.DataChannel;
    }
  }
  function shimAddTransceiver(window2, browserDetails) {
    if (!(typeof window2 === "object" && window2.RTCPeerConnection)) {
      return;
    }
    if (browserDetails.version >= 110) {
      return;
    }
    const origAddTransceiver = window2.RTCPeerConnection.prototype.addTransceiver;
    if (origAddTransceiver) {
      window2.RTCPeerConnection.prototype.addTransceiver = function addTransceiver() {
        this.setParametersPromises = [];
        let sendEncodings = arguments[1] && arguments[1].sendEncodings;
        if (sendEncodings === void 0) {
          sendEncodings = [];
        }
        sendEncodings = [...sendEncodings];
        const shouldPerformCheck = sendEncodings.length > 0;
        if (shouldPerformCheck) {
          sendEncodings.forEach((encodingParam) => {
            if ("rid" in encodingParam) {
              const ridRegex = /^[a-z0-9]{0,16}$/i;
              if (!ridRegex.test(encodingParam.rid)) {
                throw new TypeError("Invalid RID value provided.");
              }
            }
            if ("scaleResolutionDownBy" in encodingParam) {
              if (!(parseFloat(encodingParam.scaleResolutionDownBy) >= 1)) {
                throw new RangeError("scale_resolution_down_by must be >= 1.0");
              }
            }
            if ("maxFramerate" in encodingParam) {
              if (!(parseFloat(encodingParam.maxFramerate) >= 0)) {
                throw new RangeError("max_framerate must be >= 0.0");
              }
            }
          });
        }
        const transceiver = origAddTransceiver.apply(this, arguments);
        if (shouldPerformCheck) {
          const { sender } = transceiver;
          const params = sender.getParameters();
          if (!("encodings" in params) || // Avoid being fooled by patched getParameters() below.
          params.encodings.length === 1 && Object.keys(params.encodings[0]).length === 0) {
            params.encodings = sendEncodings;
            sender.sendEncodings = sendEncodings;
            this.setParametersPromises.push(
              sender.setParameters(params).then(() => {
                delete sender.sendEncodings;
              }).catch(() => {
                delete sender.sendEncodings;
              })
            );
          }
        }
        return transceiver;
      };
    }
  }
  function shimGetParameters(window2, browserDetails) {
    if (!(typeof window2 === "object" && window2.RTCRtpSender)) {
      return;
    }
    if (browserDetails.version >= 110) {
      return;
    }
    const origGetParameters = window2.RTCRtpSender.prototype.getParameters;
    if (origGetParameters) {
      window2.RTCRtpSender.prototype.getParameters = function getParameters() {
        const params = origGetParameters.apply(this, arguments);
        if (!("encodings" in params)) {
          params.encodings = [].concat(this.sendEncodings || [{}]);
        }
        return params;
      };
    }
  }
  function shimCreateOffer(window2, browserDetails) {
    if (!(typeof window2 === "object" && window2.RTCPeerConnection)) {
      return;
    }
    if (browserDetails.version >= 110) {
      return;
    }
    const origCreateOffer = window2.RTCPeerConnection.prototype.createOffer;
    window2.RTCPeerConnection.prototype.createOffer = function createOffer() {
      if (this.setParametersPromises && this.setParametersPromises.length) {
        return Promise.all(this.setParametersPromises).then(() => {
          return origCreateOffer.apply(this, arguments);
        }).finally(() => {
          this.setParametersPromises = [];
        });
      }
      return origCreateOffer.apply(this, arguments);
    };
  }
  function shimCreateAnswer(window2, browserDetails) {
    if (!(typeof window2 === "object" && window2.RTCPeerConnection)) {
      return;
    }
    if (browserDetails.version >= 110) {
      return;
    }
    const origCreateAnswer = window2.RTCPeerConnection.prototype.createAnswer;
    window2.RTCPeerConnection.prototype.createAnswer = function createAnswer() {
      if (this.setParametersPromises && this.setParametersPromises.length) {
        return Promise.all(this.setParametersPromises).then(() => {
          return origCreateAnswer.apply(this, arguments);
        }).finally(() => {
          this.setParametersPromises = [];
        });
      }
      return origCreateAnswer.apply(this, arguments);
    };
  }

  // node_modules/webrtc-adapter/src/js/safari/safari_shim.js
  var safari_shim_exports = {};
  __export(safari_shim_exports, {
    shimAudioContext: () => shimAudioContext,
    shimCallbacksAPI: () => shimCallbacksAPI,
    shimConstraints: () => shimConstraints,
    shimCreateOfferLegacy: () => shimCreateOfferLegacy,
    shimGetUserMedia: () => shimGetUserMedia3,
    shimLocalStreamsAPI: () => shimLocalStreamsAPI,
    shimRTCIceServerUrls: () => shimRTCIceServerUrls,
    shimRemoteStreamsAPI: () => shimRemoteStreamsAPI,
    shimTrackEventTransceiver: () => shimTrackEventTransceiver
  });
  function shimLocalStreamsAPI(window2) {
    if (typeof window2 !== "object" || !window2.RTCPeerConnection) {
      return;
    }
    if (!("getLocalStreams" in window2.RTCPeerConnection.prototype)) {
      window2.RTCPeerConnection.prototype.getLocalStreams = function getLocalStreams() {
        if (!this._localStreams) {
          this._localStreams = [];
        }
        return this._localStreams;
      };
    }
    if (!("addStream" in window2.RTCPeerConnection.prototype)) {
      const _addTrack = window2.RTCPeerConnection.prototype.addTrack;
      window2.RTCPeerConnection.prototype.addStream = function addStream(stream) {
        if (!this._localStreams) {
          this._localStreams = [];
        }
        if (!this._localStreams.includes(stream)) {
          this._localStreams.push(stream);
        }
        stream.getAudioTracks().forEach((track) => _addTrack.call(
          this,
          track,
          stream
        ));
        stream.getVideoTracks().forEach((track) => _addTrack.call(
          this,
          track,
          stream
        ));
      };
      window2.RTCPeerConnection.prototype.addTrack = function addTrack(track, ...streams) {
        if (streams) {
          streams.forEach((stream) => {
            if (!this._localStreams) {
              this._localStreams = [stream];
            } else if (!this._localStreams.includes(stream)) {
              this._localStreams.push(stream);
            }
          });
        }
        return _addTrack.apply(this, arguments);
      };
    }
    if (!("removeStream" in window2.RTCPeerConnection.prototype)) {
      window2.RTCPeerConnection.prototype.removeStream = function removeStream(stream) {
        if (!this._localStreams) {
          this._localStreams = [];
        }
        const index = this._localStreams.indexOf(stream);
        if (index === -1) {
          return;
        }
        this._localStreams.splice(index, 1);
        const tracks = stream.getTracks();
        this.getSenders().forEach((sender) => {
          if (tracks.includes(sender.track)) {
            this.removeTrack(sender);
          }
        });
      };
    }
  }
  function shimRemoteStreamsAPI(window2) {
    if (typeof window2 !== "object" || !window2.RTCPeerConnection) {
      return;
    }
    if (!("getRemoteStreams" in window2.RTCPeerConnection.prototype)) {
      window2.RTCPeerConnection.prototype.getRemoteStreams = function getRemoteStreams() {
        return this._remoteStreams ? this._remoteStreams : [];
      };
    }
    if (!("onaddstream" in window2.RTCPeerConnection.prototype)) {
      Object.defineProperty(window2.RTCPeerConnection.prototype, "onaddstream", {
        get() {
          return this._onaddstream;
        },
        set(f) {
          if (this._onaddstream) {
            this.removeEventListener("addstream", this._onaddstream);
            this.removeEventListener("track", this._onaddstreampoly);
          }
          this.addEventListener("addstream", this._onaddstream = f);
          this.addEventListener("track", this._onaddstreampoly = (e) => {
            e.streams.forEach((stream) => {
              if (!this._remoteStreams) {
                this._remoteStreams = [];
              }
              if (this._remoteStreams.includes(stream)) {
                return;
              }
              this._remoteStreams.push(stream);
              const event = new Event("addstream");
              event.stream = stream;
              this.dispatchEvent(event);
            });
          });
        }
      });
      const origSetRemoteDescription = window2.RTCPeerConnection.prototype.setRemoteDescription;
      window2.RTCPeerConnection.prototype.setRemoteDescription = function setRemoteDescription() {
        const pc = this;
        if (!this._onaddstreampoly) {
          this.addEventListener("track", this._onaddstreampoly = function(e) {
            e.streams.forEach((stream) => {
              if (!pc._remoteStreams) {
                pc._remoteStreams = [];
              }
              if (pc._remoteStreams.indexOf(stream) >= 0) {
                return;
              }
              pc._remoteStreams.push(stream);
              const event = new Event("addstream");
              event.stream = stream;
              pc.dispatchEvent(event);
            });
          });
        }
        return origSetRemoteDescription.apply(pc, arguments);
      };
    }
  }
  function shimCallbacksAPI(window2) {
    if (typeof window2 !== "object" || !window2.RTCPeerConnection) {
      return;
    }
    const prototype = window2.RTCPeerConnection.prototype;
    const origCreateOffer = prototype.createOffer;
    const origCreateAnswer = prototype.createAnswer;
    const setLocalDescription = prototype.setLocalDescription;
    const setRemoteDescription = prototype.setRemoteDescription;
    const addIceCandidate = prototype.addIceCandidate;
    prototype.createOffer = function createOffer(successCallback, failureCallback) {
      const options = arguments.length >= 2 ? arguments[2] : arguments[0];
      const promise = origCreateOffer.apply(this, [options]);
      if (!failureCallback) {
        return promise;
      }
      promise.then(successCallback, failureCallback);
      return Promise.resolve();
    };
    prototype.createAnswer = function createAnswer(successCallback, failureCallback) {
      const options = arguments.length >= 2 ? arguments[2] : arguments[0];
      const promise = origCreateAnswer.apply(this, [options]);
      if (!failureCallback) {
        return promise;
      }
      promise.then(successCallback, failureCallback);
      return Promise.resolve();
    };
    let withCallback = function(description, successCallback, failureCallback) {
      const promise = setLocalDescription.apply(this, [description]);
      if (!failureCallback) {
        return promise;
      }
      promise.then(successCallback, failureCallback);
      return Promise.resolve();
    };
    prototype.setLocalDescription = withCallback;
    withCallback = function(description, successCallback, failureCallback) {
      const promise = setRemoteDescription.apply(this, [description]);
      if (!failureCallback) {
        return promise;
      }
      promise.then(successCallback, failureCallback);
      return Promise.resolve();
    };
    prototype.setRemoteDescription = withCallback;
    withCallback = function(candidate, successCallback, failureCallback) {
      const promise = addIceCandidate.apply(this, [candidate]);
      if (!failureCallback) {
        return promise;
      }
      promise.then(successCallback, failureCallback);
      return Promise.resolve();
    };
    prototype.addIceCandidate = withCallback;
  }
  function shimGetUserMedia3(window2) {
    const navigator2 = window2 && window2.navigator;
    if (navigator2.mediaDevices && navigator2.mediaDevices.getUserMedia) {
      const mediaDevices = navigator2.mediaDevices;
      const _getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
      navigator2.mediaDevices.getUserMedia = (constraints) => {
        return _getUserMedia(shimConstraints(constraints));
      };
    }
    if (!navigator2.getUserMedia && navigator2.mediaDevices && navigator2.mediaDevices.getUserMedia) {
      navigator2.getUserMedia = function getUserMedia(constraints, cb, errcb) {
        navigator2.mediaDevices.getUserMedia(constraints).then(cb, errcb);
      }.bind(navigator2);
    }
  }
  function shimConstraints(constraints) {
    if (constraints && constraints.video !== void 0) {
      return Object.assign(
        {},
        constraints,
        { video: compactObject(constraints.video) }
      );
    }
    return constraints;
  }
  function shimRTCIceServerUrls(window2) {
    if (!window2.RTCPeerConnection) {
      return;
    }
    const OrigPeerConnection = window2.RTCPeerConnection;
    window2.RTCPeerConnection = function RTCPeerConnection2(pcConfig, pcConstraints) {
      if (pcConfig && pcConfig.iceServers) {
        const newIceServers = [];
        for (let i = 0; i < pcConfig.iceServers.length; i++) {
          let server = pcConfig.iceServers[i];
          if (server.urls === void 0 && server.url) {
            deprecated("RTCIceServer.url", "RTCIceServer.urls");
            server = JSON.parse(JSON.stringify(server));
            server.urls = server.url;
            delete server.url;
            newIceServers.push(server);
          } else {
            newIceServers.push(pcConfig.iceServers[i]);
          }
        }
        pcConfig.iceServers = newIceServers;
      }
      return new OrigPeerConnection(pcConfig, pcConstraints);
    };
    window2.RTCPeerConnection.prototype = OrigPeerConnection.prototype;
    if ("generateCertificate" in OrigPeerConnection) {
      Object.defineProperty(window2.RTCPeerConnection, "generateCertificate", {
        get() {
          return OrigPeerConnection.generateCertificate;
        }
      });
    }
  }
  function shimTrackEventTransceiver(window2) {
    if (typeof window2 === "object" && window2.RTCTrackEvent && "receiver" in window2.RTCTrackEvent.prototype && !("transceiver" in window2.RTCTrackEvent.prototype)) {
      Object.defineProperty(window2.RTCTrackEvent.prototype, "transceiver", {
        get() {
          return { receiver: this.receiver };
        }
      });
    }
  }
  function shimCreateOfferLegacy(window2) {
    const origCreateOffer = window2.RTCPeerConnection.prototype.createOffer;
    window2.RTCPeerConnection.prototype.createOffer = function createOffer(offerOptions) {
      if (offerOptions) {
        if (typeof offerOptions.offerToReceiveAudio !== "undefined") {
          offerOptions.offerToReceiveAudio = !!offerOptions.offerToReceiveAudio;
        }
        const audioTransceiver = this.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === "audio");
        if (offerOptions.offerToReceiveAudio === false && audioTransceiver) {
          if (audioTransceiver.direction === "sendrecv") {
            if (audioTransceiver.setDirection) {
              audioTransceiver.setDirection("sendonly");
            } else {
              audioTransceiver.direction = "sendonly";
            }
          } else if (audioTransceiver.direction === "recvonly") {
            if (audioTransceiver.setDirection) {
              audioTransceiver.setDirection("inactive");
            } else {
              audioTransceiver.direction = "inactive";
            }
          }
        } else if (offerOptions.offerToReceiveAudio === true && !audioTransceiver) {
          this.addTransceiver("audio", { direction: "recvonly" });
        }
        if (typeof offerOptions.offerToReceiveVideo !== "undefined") {
          offerOptions.offerToReceiveVideo = !!offerOptions.offerToReceiveVideo;
        }
        const videoTransceiver = this.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === "video");
        if (offerOptions.offerToReceiveVideo === false && videoTransceiver) {
          if (videoTransceiver.direction === "sendrecv") {
            if (videoTransceiver.setDirection) {
              videoTransceiver.setDirection("sendonly");
            } else {
              videoTransceiver.direction = "sendonly";
            }
          } else if (videoTransceiver.direction === "recvonly") {
            if (videoTransceiver.setDirection) {
              videoTransceiver.setDirection("inactive");
            } else {
              videoTransceiver.direction = "inactive";
            }
          }
        } else if (offerOptions.offerToReceiveVideo === true && !videoTransceiver) {
          this.addTransceiver("video", { direction: "recvonly" });
        }
      }
      return origCreateOffer.apply(this, arguments);
    };
  }
  function shimAudioContext(window2) {
    if (typeof window2 !== "object" || window2.AudioContext) {
      return;
    }
    window2.AudioContext = window2.webkitAudioContext;
  }

  // node_modules/webrtc-adapter/src/js/common_shim.js
  var common_shim_exports = {};
  __export(common_shim_exports, {
    removeExtmapAllowMixed: () => removeExtmapAllowMixed,
    shimAddIceCandidateNullOrEmpty: () => shimAddIceCandidateNullOrEmpty,
    shimConnectionState: () => shimConnectionState,
    shimMaxMessageSize: () => shimMaxMessageSize,
    shimParameterlessSetLocalDescription: () => shimParameterlessSetLocalDescription,
    shimRTCIceCandidate: () => shimRTCIceCandidate,
    shimRTCIceCandidateRelayProtocol: () => shimRTCIceCandidateRelayProtocol,
    shimSendThrowTypeError: () => shimSendThrowTypeError
  });
  var import_sdp = __toESM(require_sdp());
  function shimRTCIceCandidate(window2) {
    if (!window2.RTCIceCandidate || window2.RTCIceCandidate && "foundation" in window2.RTCIceCandidate.prototype) {
      return;
    }
    const NativeRTCIceCandidate = window2.RTCIceCandidate;
    window2.RTCIceCandidate = function RTCIceCandidate(args) {
      if (typeof args === "object" && args.candidate && args.candidate.indexOf("a=") === 0) {
        args = JSON.parse(JSON.stringify(args));
        args.candidate = args.candidate.substring(2);
      }
      if (args.candidate && args.candidate.length) {
        const nativeCandidate = new NativeRTCIceCandidate(args);
        const parsedCandidate = import_sdp.default.parseCandidate(args.candidate);
        for (const key in parsedCandidate) {
          if (!(key in nativeCandidate)) {
            Object.defineProperty(
              nativeCandidate,
              key,
              { value: parsedCandidate[key] }
            );
          }
        }
        nativeCandidate.toJSON = function toJSON() {
          return {
            candidate: nativeCandidate.candidate,
            sdpMid: nativeCandidate.sdpMid,
            sdpMLineIndex: nativeCandidate.sdpMLineIndex,
            usernameFragment: nativeCandidate.usernameFragment
          };
        };
        return nativeCandidate;
      }
      return new NativeRTCIceCandidate(args);
    };
    window2.RTCIceCandidate.prototype = NativeRTCIceCandidate.prototype;
    wrapPeerConnectionEvent(window2, "icecandidate", (e) => {
      if (e.candidate) {
        Object.defineProperty(e, "candidate", {
          value: new window2.RTCIceCandidate(e.candidate),
          writable: "false"
        });
      }
      return e;
    });
  }
  function shimRTCIceCandidateRelayProtocol(window2) {
    if (!window2.RTCIceCandidate || window2.RTCIceCandidate && "relayProtocol" in window2.RTCIceCandidate.prototype) {
      return;
    }
    wrapPeerConnectionEvent(window2, "icecandidate", (e) => {
      if (e.candidate) {
        const parsedCandidate = import_sdp.default.parseCandidate(e.candidate.candidate);
        if (parsedCandidate.type === "relay") {
          e.candidate.relayProtocol = {
            0: "tls",
            1: "tcp",
            2: "udp"
          }[parsedCandidate.priority >> 24];
        }
      }
      return e;
    });
  }
  function shimMaxMessageSize(window2, browserDetails) {
    if (!window2.RTCPeerConnection) {
      return;
    }
    if (browserDetails.browser === "chrome" && browserDetails.version > 102) {
      return;
    }
    if (browserDetails.browser === "firefox" && browserDetails.version >= 113) {
      return;
    }
    if (!("sctp" in window2.RTCPeerConnection.prototype)) {
      Object.defineProperty(window2.RTCPeerConnection.prototype, "sctp", {
        get() {
          return typeof this._sctp === "undefined" ? null : this._sctp;
        }
      });
    }
    const sctpInDescription = function(description) {
      if (!description || !description.sdp) {
        return false;
      }
      const sections = import_sdp.default.splitSections(description.sdp);
      sections.shift();
      return sections.some((mediaSection) => {
        const mLine = import_sdp.default.parseMLine(mediaSection);
        return mLine && mLine.kind === "application" && mLine.protocol.indexOf("SCTP") !== -1;
      });
    };
    const getRemoteFirefoxVersion = function(description) {
      const match = description.sdp.match(/mozilla...THIS_IS_SDPARTA-(\d+)/);
      if (match === null || match.length < 2) {
        return -1;
      }
      const version = parseInt(match[1], 10);
      return version !== version ? -1 : version;
    };
    const getCanSendMaxMessageSize = function(remoteIsFirefox) {
      let canSendMaxMessageSize = 65536;
      if (browserDetails.browser === "firefox") {
        if (browserDetails.version < 57) {
          if (remoteIsFirefox === -1) {
            canSendMaxMessageSize = 16384;
          } else {
            canSendMaxMessageSize = 2147483637;
          }
        } else if (browserDetails.version < 60) {
          canSendMaxMessageSize = browserDetails.version === 57 ? 65535 : 65536;
        } else {
          canSendMaxMessageSize = 2147483637;
        }
      }
      return canSendMaxMessageSize;
    };
    const getMaxMessageSize = function(description, remoteIsFirefox) {
      let maxMessageSize = 65536;
      if (browserDetails.browser === "firefox" && browserDetails.version === 57) {
        maxMessageSize = 65535;
      }
      const match = import_sdp.default.matchPrefix(
        description.sdp,
        "a=max-message-size:"
      );
      if (match.length > 0) {
        maxMessageSize = parseInt(match[0].substring(19), 10);
      } else if (browserDetails.browser === "firefox" && remoteIsFirefox !== -1) {
        maxMessageSize = 2147483637;
      }
      return maxMessageSize;
    };
    const origSetRemoteDescription = window2.RTCPeerConnection.prototype.setRemoteDescription;
    window2.RTCPeerConnection.prototype.setRemoteDescription = function setRemoteDescription() {
      this._sctp = null;
      if (browserDetails.browser === "chrome" && browserDetails.version >= 76) {
        const { sdpSemantics } = this.getConfiguration();
        if (sdpSemantics === "plan-b") {
          Object.defineProperty(this, "sctp", {
            get() {
              return typeof this._sctp === "undefined" ? null : this._sctp;
            },
            enumerable: true,
            configurable: true
          });
        }
      }
      if (sctpInDescription(arguments[0])) {
        const isFirefox = getRemoteFirefoxVersion(arguments[0]);
        const canSendMMS = getCanSendMaxMessageSize(isFirefox);
        const remoteMMS = getMaxMessageSize(arguments[0], isFirefox);
        let maxMessageSize;
        if (canSendMMS === 0 && remoteMMS === 0) {
          maxMessageSize = Number.POSITIVE_INFINITY;
        } else if (canSendMMS === 0 || remoteMMS === 0) {
          maxMessageSize = Math.max(canSendMMS, remoteMMS);
        } else {
          maxMessageSize = Math.min(canSendMMS, remoteMMS);
        }
        const sctp = {};
        Object.defineProperty(sctp, "maxMessageSize", {
          get() {
            return maxMessageSize;
          }
        });
        this._sctp = sctp;
      }
      return origSetRemoteDescription.apply(this, arguments);
    };
  }
  function shimSendThrowTypeError(window2, browserDetails) {
    if (!(window2.RTCPeerConnection && "createDataChannel" in window2.RTCPeerConnection.prototype)) {
      return;
    }
    if (browserDetails.browser === "chrome" && browserDetails.version >= 149) {
      return;
    }
    if (browserDetails.browser === "firefox" && browserDetails.version > 60) {
      return;
    }
    function wrapDcSend(dc, pc) {
      const origDataChannelSend = dc.send;
      dc.send = function send() {
        const data = arguments[0];
        const length = data.length || data.size || data.byteLength;
        if (dc.readyState === "open" && pc.sctp && length > pc.sctp.maxMessageSize) {
          throw new TypeError("Message too large (can send a maximum of " + pc.sctp.maxMessageSize + " bytes)");
        }
        return origDataChannelSend.apply(dc, arguments);
      };
    }
    const origCreateDataChannel = window2.RTCPeerConnection.prototype.createDataChannel;
    window2.RTCPeerConnection.prototype.createDataChannel = function createDataChannel() {
      const dataChannel = origCreateDataChannel.apply(this, arguments);
      wrapDcSend(dataChannel, this);
      return dataChannel;
    };
    wrapPeerConnectionEvent(window2, "datachannel", (e) => {
      wrapDcSend(e.channel, e.target);
      return e;
    });
  }
  function shimConnectionState(window2) {
    if (!window2.RTCPeerConnection || "connectionState" in window2.RTCPeerConnection.prototype) {
      return;
    }
    const proto = window2.RTCPeerConnection.prototype;
    Object.defineProperty(proto, "connectionState", {
      get() {
        return {
          completed: "connected",
          checking: "connecting"
        }[this.iceConnectionState] || this.iceConnectionState;
      },
      enumerable: true,
      configurable: true
    });
    Object.defineProperty(proto, "onconnectionstatechange", {
      get() {
        return this._onconnectionstatechange || null;
      },
      set(cb) {
        if (this._onconnectionstatechange) {
          this.removeEventListener(
            "connectionstatechange",
            this._onconnectionstatechange
          );
          delete this._onconnectionstatechange;
        }
        if (cb) {
          this.addEventListener(
            "connectionstatechange",
            this._onconnectionstatechange = cb
          );
        }
      },
      enumerable: true,
      configurable: true
    });
    ["setLocalDescription", "setRemoteDescription"].forEach((method) => {
      const origMethod = proto[method];
      proto[method] = function() {
        if (!this._connectionstatechangepoly) {
          this._connectionstatechangepoly = (e) => {
            const pc = e.target;
            if (pc._lastConnectionState !== pc.connectionState) {
              pc._lastConnectionState = pc.connectionState;
              const newEvent = new Event("connectionstatechange", e);
              pc.dispatchEvent(newEvent);
            }
            return e;
          };
          this.addEventListener(
            "iceconnectionstatechange",
            this._connectionstatechangepoly
          );
        }
        return origMethod.apply(this, arguments);
      };
    });
  }
  function removeExtmapAllowMixed(window2, browserDetails) {
    if (!window2.RTCPeerConnection) {
      return;
    }
    if (browserDetails.browser === "chrome" && browserDetails.version >= 71) {
      return;
    }
    if (browserDetails.browser === "safari" && browserDetails._safariVersion >= 13.1) {
      return;
    }
    const nativeSRD = window2.RTCPeerConnection.prototype.setRemoteDescription;
    window2.RTCPeerConnection.prototype.setRemoteDescription = function setRemoteDescription(desc) {
      if (desc && desc.sdp && desc.sdp.indexOf("\na=extmap-allow-mixed") !== -1) {
        const sdp2 = desc.sdp.split("\n").filter((line) => {
          return line.trim() !== "a=extmap-allow-mixed";
        }).join("\n");
        if (window2.RTCSessionDescription && desc instanceof window2.RTCSessionDescription) {
          arguments[0] = new window2.RTCSessionDescription({
            type: desc.type,
            sdp: sdp2
          });
        } else {
          desc.sdp = sdp2;
        }
      }
      return nativeSRD.apply(this, arguments);
    };
  }
  function shimAddIceCandidateNullOrEmpty(window2, browserDetails) {
    if (!(window2.RTCPeerConnection && window2.RTCPeerConnection.prototype)) {
      return;
    }
    const nativeAddIceCandidate = window2.RTCPeerConnection.prototype.addIceCandidate;
    if (!nativeAddIceCandidate || nativeAddIceCandidate.length === 0) {
      return;
    }
    window2.RTCPeerConnection.prototype.addIceCandidate = function addIceCandidate() {
      if (!arguments[0]) {
        if (arguments[1]) {
          arguments[1].apply(null);
        }
        return Promise.resolve();
      }
      if ((browserDetails.browser === "chrome" && browserDetails.version < 78 || browserDetails.browser === "firefox" && browserDetails.version < 68 || browserDetails.browser === "safari") && arguments[0] && arguments[0].candidate === "") {
        return Promise.resolve();
      }
      return nativeAddIceCandidate.apply(this, arguments);
    };
  }
  function shimParameterlessSetLocalDescription(window2, browserDetails) {
    if (!(window2.RTCPeerConnection && window2.RTCPeerConnection.prototype)) {
      return;
    }
    const nativeSetLocalDescription = window2.RTCPeerConnection.prototype.setLocalDescription;
    if (!nativeSetLocalDescription || nativeSetLocalDescription.length === 0) {
      return;
    }
    window2.RTCPeerConnection.prototype.setLocalDescription = function setLocalDescription() {
      let desc = arguments[0] || {};
      if (typeof desc !== "object" || desc.type && desc.sdp) {
        return nativeSetLocalDescription.apply(this, arguments);
      }
      desc = { type: desc.type, sdp: desc.sdp };
      if (!desc.type) {
        switch (this.signalingState) {
          case "stable":
          case "have-local-offer":
          case "have-remote-pranswer":
            desc.type = "offer";
            break;
          default:
            desc.type = "answer";
            break;
        }
      }
      if (desc.sdp || desc.type !== "offer" && desc.type !== "answer") {
        return nativeSetLocalDescription.apply(this, [desc]);
      }
      const func = desc.type === "offer" ? this.createOffer : this.createAnswer;
      return func.apply(this).then((d) => nativeSetLocalDescription.apply(this, [d]));
    };
  }

  // node_modules/webrtc-adapter/src/js/adapter_factory.js
  var sdp = __toESM(require_sdp());
  function adapterFactory({ window: window2 } = {}, options = {
    shimChrome: true,
    shimFirefox: true,
    shimSafari: true
  }) {
    const logging2 = log;
    const browserDetails = detectBrowser(window2);
    const adapter2 = {
      browserDetails,
      commonShim: common_shim_exports,
      extractVersion,
      disableLog,
      disableWarnings,
      // Expose sdp as a convenience. For production apps include directly.
      sdp
    };
    switch (browserDetails.browser) {
      case "chrome":
        if (!chrome_shim_exports || !shimPeerConnection || !options.shimChrome) {
          logging2("Chrome shim is not included in this adapter release.");
          return adapter2;
        }
        if (browserDetails.version === null) {
          logging2("Chrome shim can not determine version, not shimming.");
          return adapter2;
        }
        logging2("adapter.js shimming chrome.");
        adapter2.browserShim = chrome_shim_exports;
        shimAddIceCandidateNullOrEmpty(window2, browserDetails);
        shimParameterlessSetLocalDescription(window2, browserDetails);
        shimGetUserMedia(window2, browserDetails);
        shimMediaStream(window2, browserDetails);
        shimPeerConnection(window2, browserDetails);
        shimOnTrack(window2, browserDetails);
        shimAddTrackRemoveTrack(window2, browserDetails);
        shimGetSendersWithDtmf(window2, browserDetails);
        shimSenderReceiverGetStats(window2, browserDetails);
        fixNegotiationNeeded(window2, browserDetails);
        shimRTCIceCandidate(window2, browserDetails);
        shimRTCIceCandidateRelayProtocol(window2, browserDetails);
        shimConnectionState(window2, browserDetails);
        shimMaxMessageSize(window2, browserDetails);
        shimSendThrowTypeError(window2, browserDetails);
        removeExtmapAllowMixed(window2, browserDetails);
        break;
      case "firefox":
        if (!firefox_shim_exports || !shimPeerConnection2 || !options.shimFirefox) {
          logging2("Firefox shim is not included in this adapter release.");
          return adapter2;
        }
        logging2("adapter.js shimming firefox.");
        adapter2.browserShim = firefox_shim_exports;
        shimAddIceCandidateNullOrEmpty(window2, browserDetails);
        shimParameterlessSetLocalDescription(window2, browserDetails);
        shimGetUserMedia2(window2, browserDetails);
        shimPeerConnection2(window2, browserDetails);
        shimGetStats(window2, browserDetails);
        shimOnTrack2(window2, browserDetails);
        shimRemoveStream(window2, browserDetails);
        shimSenderGetStats(window2, browserDetails);
        shimReceiverGetStats(window2, browserDetails);
        shimRTCDataChannel(window2, browserDetails);
        shimAddTransceiver(window2, browserDetails);
        shimGetParameters(window2, browserDetails);
        shimCreateOffer(window2, browserDetails);
        shimCreateAnswer(window2, browserDetails);
        shimRTCIceCandidate(window2, browserDetails);
        shimConnectionState(window2, browserDetails);
        shimMaxMessageSize(window2, browserDetails);
        shimSendThrowTypeError(window2, browserDetails);
        break;
      case "safari":
        if (!safari_shim_exports || !options.shimSafari) {
          logging2("Safari shim is not included in this adapter release.");
          return adapter2;
        }
        logging2("adapter.js shimming safari.");
        adapter2.browserShim = safari_shim_exports;
        shimAddIceCandidateNullOrEmpty(window2, browserDetails);
        shimParameterlessSetLocalDescription(window2, browserDetails);
        shimRTCIceServerUrls(window2, browserDetails);
        shimCreateOfferLegacy(window2, browserDetails);
        shimCallbacksAPI(window2, browserDetails);
        shimLocalStreamsAPI(window2, browserDetails);
        shimRemoteStreamsAPI(window2, browserDetails);
        shimTrackEventTransceiver(window2, browserDetails);
        shimGetUserMedia3(window2, browserDetails);
        shimAudioContext(window2, browserDetails);
        shimRTCIceCandidate(window2, browserDetails);
        shimRTCIceCandidateRelayProtocol(window2, browserDetails);
        shimMaxMessageSize(window2, browserDetails);
        shimSendThrowTypeError(window2, browserDetails);
        removeExtmapAllowMixed(window2, browserDetails);
        break;
      default:
        logging2("Unsupported browser!");
        break;
    }
    return adapter2;
  }

  // node_modules/webrtc-adapter/src/js/adapter_core.js
  var adapter = adapterFactory({ window: typeof window === "undefined" ? void 0 : window });
  var adapter_core_default = adapter;

  // node_modules/peerjs/dist/bundler.mjs
  function $parcel$export(e, n, v, s) {
    Object.defineProperty(e, n, { get: v, set: s, enumerable: true, configurable: true });
  }
  var $fcbcc7538a6776d5$export$f1c5f4c9cb95390b = class {
    constructor() {
      this.chunkedMTU = 16300;
      this._dataCount = 1;
      this.chunk = (blob) => {
        const chunks = [];
        const size = blob.byteLength;
        const total = Math.ceil(size / this.chunkedMTU);
        let index = 0;
        let start = 0;
        while (start < size) {
          const end = Math.min(size, start + this.chunkedMTU);
          const b = blob.slice(start, end);
          const chunk = {
            __peerData: this._dataCount,
            n: index,
            data: b,
            total
          };
          chunks.push(chunk);
          start = end;
          index++;
        }
        this._dataCount++;
        return chunks;
      };
    }
  };
  function $fcbcc7538a6776d5$export$52c89ebcdc4f53f2(bufs) {
    let size = 0;
    for (const buf of bufs) size += buf.byteLength;
    const result = new Uint8Array(size);
    let offset = 0;
    for (const buf of bufs) {
      result.set(buf, offset);
      offset += buf.byteLength;
    }
    return result;
  }
  var $fb63e766cfafaab9$var$webRTCAdapter = (
    //@ts-ignore
    (0, adapter_core_default).default || (0, adapter_core_default)
  );
  var $fb63e766cfafaab9$export$25be9502477c137d = new class {
    isWebRTCSupported() {
      return typeof RTCPeerConnection !== "undefined";
    }
    isBrowserSupported() {
      const browser = this.getBrowser();
      const version = this.getVersion();
      const validBrowser = this.supportedBrowsers.includes(browser);
      if (!validBrowser) return false;
      if (browser === "chrome") return version >= this.minChromeVersion;
      if (browser === "firefox") return version >= this.minFirefoxVersion;
      if (browser === "safari") return !this.isIOS && version >= this.minSafariVersion;
      return false;
    }
    getBrowser() {
      return $fb63e766cfafaab9$var$webRTCAdapter.browserDetails.browser;
    }
    getVersion() {
      return $fb63e766cfafaab9$var$webRTCAdapter.browserDetails.version || 0;
    }
    isUnifiedPlanSupported() {
      const browser = this.getBrowser();
      const version = $fb63e766cfafaab9$var$webRTCAdapter.browserDetails.version || 0;
      if (browser === "chrome" && version < this.minChromeVersion) return false;
      if (browser === "firefox" && version >= this.minFirefoxVersion) return true;
      if (!window.RTCRtpTransceiver || !("currentDirection" in RTCRtpTransceiver.prototype)) return false;
      let tempPc;
      let supported = false;
      try {
        tempPc = new RTCPeerConnection();
        tempPc.addTransceiver("audio");
        supported = true;
      } catch (e) {
      } finally {
        if (tempPc) tempPc.close();
      }
      return supported;
    }
    toString() {
      return `Supports:
    browser:${this.getBrowser()}
    version:${this.getVersion()}
    isIOS:${this.isIOS}
    isWebRTCSupported:${this.isWebRTCSupported()}
    isBrowserSupported:${this.isBrowserSupported()}
    isUnifiedPlanSupported:${this.isUnifiedPlanSupported()}`;
    }
    constructor() {
      this.isIOS = typeof navigator !== "undefined" ? [
        "iPad",
        "iPhone",
        "iPod"
      ].includes(navigator.platform) : false;
      this.supportedBrowsers = [
        "firefox",
        "chrome",
        "safari"
      ];
      this.minFirefoxVersion = 59;
      this.minChromeVersion = 72;
      this.minSafariVersion = 605;
    }
  }();
  var $9a84a32bf0bf36bb$export$f35f128fd59ea256 = (id) => {
    return !id || /^[A-Za-z0-9]+(?:[ _-][A-Za-z0-9]+)*$/.test(id);
  };
  var $0e5fd1585784c252$export$4e61f672936bec77 = () => Math.random().toString(36).slice(2);
  var $4f4134156c446392$var$DEFAULT_CONFIG = {
    iceServers: [
      {
        urls: "stun:stun.l.google.com:19302"
      },
      {
        urls: [
          "turn:eu-0.turn.peerjs.com:3478",
          "turn:us-0.turn.peerjs.com:3478"
        ],
        username: "peerjs",
        credential: "peerjsp"
      }
    ],
    sdpSemantics: "unified-plan"
  };
  var $4f4134156c446392$export$f8f26dd395d7e1bd = class extends (0, $fcbcc7538a6776d5$export$f1c5f4c9cb95390b) {
    noop() {
    }
    blobToArrayBuffer(blob, cb) {
      const fr = new FileReader();
      fr.onload = function(evt) {
        if (evt.target) cb(evt.target.result);
      };
      fr.readAsArrayBuffer(blob);
      return fr;
    }
    binaryStringToArrayBuffer(binary) {
      const byteArray = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) byteArray[i] = binary.charCodeAt(i) & 255;
      return byteArray.buffer;
    }
    isSecure() {
      return location.protocol === "https:";
    }
    constructor(...args) {
      super(...args), this.CLOUD_HOST = "0.peerjs.com", this.CLOUD_PORT = 443, // Browsers that need chunking:
      this.chunkedBrowsers = {
        Chrome: 1,
        chrome: 1
      }, // Returns browser-agnostic default config
      this.defaultConfig = $4f4134156c446392$var$DEFAULT_CONFIG, this.browser = (0, $fb63e766cfafaab9$export$25be9502477c137d).getBrowser(), this.browserVersion = (0, $fb63e766cfafaab9$export$25be9502477c137d).getVersion(), this.pack = $0cfd7828ad59115f$export$2a703dbb0cb35339, this.unpack = $0cfd7828ad59115f$export$417857010dc9287f, /**
      * A hash of WebRTC features mapped to booleans that correspond to whether the feature is supported by the current browser.
      *
      * :::caution
      * Only the properties documented here are guaranteed to be present on `util.supports`
      * :::
      */
      this.supports = (function() {
        const supported = {
          browser: (0, $fb63e766cfafaab9$export$25be9502477c137d).isBrowserSupported(),
          webRTC: (0, $fb63e766cfafaab9$export$25be9502477c137d).isWebRTCSupported(),
          audioVideo: false,
          data: false,
          binaryBlob: false,
          reliable: false
        };
        if (!supported.webRTC) return supported;
        let pc;
        try {
          pc = new RTCPeerConnection($4f4134156c446392$var$DEFAULT_CONFIG);
          supported.audioVideo = true;
          let dc;
          try {
            dc = pc.createDataChannel("_PEERJSTEST", {
              ordered: true
            });
            supported.data = true;
            supported.reliable = !!dc.ordered;
            try {
              dc.binaryType = "blob";
              supported.binaryBlob = !(0, $fb63e766cfafaab9$export$25be9502477c137d).isIOS;
            } catch (e) {
            }
          } catch (e) {
          } finally {
            if (dc) dc.close();
          }
        } catch (e) {
        } finally {
          if (pc) pc.close();
        }
        return supported;
      })(), // Ensure alphanumeric ids
      this.validateId = (0, $9a84a32bf0bf36bb$export$f35f128fd59ea256), this.randomToken = (0, $0e5fd1585784c252$export$4e61f672936bec77);
    }
  };
  var $4f4134156c446392$export$7debb50ef11d5e0b = new $4f4134156c446392$export$f8f26dd395d7e1bd();
  var $257947e92926277a$var$LOG_PREFIX = "PeerJS: ";
  var $257947e92926277a$var$Logger = class {
    get logLevel() {
      return this._logLevel;
    }
    set logLevel(logLevel) {
      this._logLevel = logLevel;
    }
    log(...args) {
      if (this._logLevel >= 3) this._print(3, ...args);
    }
    warn(...args) {
      if (this._logLevel >= 2) this._print(2, ...args);
    }
    error(...args) {
      if (this._logLevel >= 1) this._print(1, ...args);
    }
    setLogFunction(fn) {
      this._print = fn;
    }
    _print(logLevel, ...rest) {
      const copy = [
        $257947e92926277a$var$LOG_PREFIX,
        ...rest
      ];
      for (const i in copy) if (copy[i] instanceof Error) copy[i] = "(" + copy[i].name + ") " + copy[i].message;
      if (logLevel >= 3) console.log(...copy);
      else if (logLevel >= 2) console.warn("WARNING", ...copy);
      else if (logLevel >= 1) console.error("ERROR", ...copy);
    }
    constructor() {
      this._logLevel = 0;
    }
  };
  var $257947e92926277a$export$2e2bcd8739ae039 = new $257947e92926277a$var$Logger();
  var $c4dcfd1d1ea86647$exports = {};
  var $c4dcfd1d1ea86647$var$has = Object.prototype.hasOwnProperty;
  var $c4dcfd1d1ea86647$var$prefix = "~";
  function $c4dcfd1d1ea86647$var$Events() {
  }
  if (Object.create) {
    $c4dcfd1d1ea86647$var$Events.prototype = /* @__PURE__ */ Object.create(null);
    if (!new $c4dcfd1d1ea86647$var$Events().__proto__) $c4dcfd1d1ea86647$var$prefix = false;
  }
  function $c4dcfd1d1ea86647$var$EE(fn, context, once2) {
    this.fn = fn;
    this.context = context;
    this.once = once2 || false;
  }
  function $c4dcfd1d1ea86647$var$addListener(emitter, event, fn, context, once2) {
    if (typeof fn !== "function") throw new TypeError("The listener must be a function");
    var listener = new $c4dcfd1d1ea86647$var$EE(fn, context || emitter, once2), evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event;
    if (!emitter._events[evt]) emitter._events[evt] = listener, emitter._eventsCount++;
    else if (!emitter._events[evt].fn) emitter._events[evt].push(listener);
    else emitter._events[evt] = [
      emitter._events[evt],
      listener
    ];
    return emitter;
  }
  function $c4dcfd1d1ea86647$var$clearEvent(emitter, evt) {
    if (--emitter._eventsCount === 0) emitter._events = new $c4dcfd1d1ea86647$var$Events();
    else delete emitter._events[evt];
  }
  function $c4dcfd1d1ea86647$var$EventEmitter() {
    this._events = new $c4dcfd1d1ea86647$var$Events();
    this._eventsCount = 0;
  }
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.eventNames = function eventNames() {
    var names = [], events, name;
    if (this._eventsCount === 0) return names;
    for (name in events = this._events) if ($c4dcfd1d1ea86647$var$has.call(events, name)) names.push($c4dcfd1d1ea86647$var$prefix ? name.slice(1) : name);
    if (Object.getOwnPropertySymbols) return names.concat(Object.getOwnPropertySymbols(events));
    return names;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.listeners = function listeners(event) {
    var evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event, handlers = this._events[evt];
    if (!handlers) return [];
    if (handlers.fn) return [
      handlers.fn
    ];
    for (var i = 0, l = handlers.length, ee = new Array(l); i < l; i++) ee[i] = handlers[i].fn;
    return ee;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.listenerCount = function listenerCount(event) {
    var evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event, listeners2 = this._events[evt];
    if (!listeners2) return 0;
    if (listeners2.fn) return 1;
    return listeners2.length;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.emit = function emit(event, a1, a2, a3, a4, a5) {
    var evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event;
    if (!this._events[evt]) return false;
    var listeners2 = this._events[evt], len = arguments.length, args, i;
    if (listeners2.fn) {
      if (listeners2.once) this.removeListener(event, listeners2.fn, void 0, true);
      switch (len) {
        case 1:
          return listeners2.fn.call(listeners2.context), true;
        case 2:
          return listeners2.fn.call(listeners2.context, a1), true;
        case 3:
          return listeners2.fn.call(listeners2.context, a1, a2), true;
        case 4:
          return listeners2.fn.call(listeners2.context, a1, a2, a3), true;
        case 5:
          return listeners2.fn.call(listeners2.context, a1, a2, a3, a4), true;
        case 6:
          return listeners2.fn.call(listeners2.context, a1, a2, a3, a4, a5), true;
      }
      for (i = 1, args = new Array(len - 1); i < len; i++) args[i - 1] = arguments[i];
      listeners2.fn.apply(listeners2.context, args);
    } else {
      var length = listeners2.length, j;
      for (i = 0; i < length; i++) {
        if (listeners2[i].once) this.removeListener(event, listeners2[i].fn, void 0, true);
        switch (len) {
          case 1:
            listeners2[i].fn.call(listeners2[i].context);
            break;
          case 2:
            listeners2[i].fn.call(listeners2[i].context, a1);
            break;
          case 3:
            listeners2[i].fn.call(listeners2[i].context, a1, a2);
            break;
          case 4:
            listeners2[i].fn.call(listeners2[i].context, a1, a2, a3);
            break;
          default:
            if (!args) for (j = 1, args = new Array(len - 1); j < len; j++) args[j - 1] = arguments[j];
            listeners2[i].fn.apply(listeners2[i].context, args);
        }
      }
    }
    return true;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.on = function on(event, fn, context) {
    return $c4dcfd1d1ea86647$var$addListener(this, event, fn, context, false);
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.once = function once(event, fn, context) {
    return $c4dcfd1d1ea86647$var$addListener(this, event, fn, context, true);
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.removeListener = function removeListener(event, fn, context, once2) {
    var evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event;
    if (!this._events[evt]) return this;
    if (!fn) {
      $c4dcfd1d1ea86647$var$clearEvent(this, evt);
      return this;
    }
    var listeners2 = this._events[evt];
    if (listeners2.fn) {
      if (listeners2.fn === fn && (!once2 || listeners2.once) && (!context || listeners2.context === context)) $c4dcfd1d1ea86647$var$clearEvent(this, evt);
    } else {
      for (var i = 0, events = [], length = listeners2.length; i < length; i++) if (listeners2[i].fn !== fn || once2 && !listeners2[i].once || context && listeners2[i].context !== context) events.push(listeners2[i]);
      if (events.length) this._events[evt] = events.length === 1 ? events[0] : events;
      else $c4dcfd1d1ea86647$var$clearEvent(this, evt);
    }
    return this;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.removeAllListeners = function removeAllListeners(event) {
    var evt;
    if (event) {
      evt = $c4dcfd1d1ea86647$var$prefix ? $c4dcfd1d1ea86647$var$prefix + event : event;
      if (this._events[evt]) $c4dcfd1d1ea86647$var$clearEvent(this, evt);
    } else {
      this._events = new $c4dcfd1d1ea86647$var$Events();
      this._eventsCount = 0;
    }
    return this;
  };
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.off = $c4dcfd1d1ea86647$var$EventEmitter.prototype.removeListener;
  $c4dcfd1d1ea86647$var$EventEmitter.prototype.addListener = $c4dcfd1d1ea86647$var$EventEmitter.prototype.on;
  $c4dcfd1d1ea86647$var$EventEmitter.prefixed = $c4dcfd1d1ea86647$var$prefix;
  $c4dcfd1d1ea86647$var$EventEmitter.EventEmitter = $c4dcfd1d1ea86647$var$EventEmitter;
  $c4dcfd1d1ea86647$exports = $c4dcfd1d1ea86647$var$EventEmitter;
  var $78455e22dea96b8c$exports = {};
  $parcel$export($78455e22dea96b8c$exports, "ConnectionType", () => $78455e22dea96b8c$export$3157d57b4135e3bc);
  $parcel$export($78455e22dea96b8c$exports, "PeerErrorType", () => $78455e22dea96b8c$export$9547aaa2e39030ff);
  $parcel$export($78455e22dea96b8c$exports, "BaseConnectionErrorType", () => $78455e22dea96b8c$export$7974935686149686);
  $parcel$export($78455e22dea96b8c$exports, "DataConnectionErrorType", () => $78455e22dea96b8c$export$49ae800c114df41d);
  $parcel$export($78455e22dea96b8c$exports, "SerializationType", () => $78455e22dea96b8c$export$89f507cf986a947);
  $parcel$export($78455e22dea96b8c$exports, "SocketEventType", () => $78455e22dea96b8c$export$3b5c4a4b6354f023);
  $parcel$export($78455e22dea96b8c$exports, "ServerMessageType", () => $78455e22dea96b8c$export$adb4a1754da6f10d);
  var $78455e22dea96b8c$export$3157d57b4135e3bc = /* @__PURE__ */ (function(ConnectionType) {
    ConnectionType["Data"] = "data";
    ConnectionType["Media"] = "media";
    return ConnectionType;
  })({});
  var $78455e22dea96b8c$export$9547aaa2e39030ff = /* @__PURE__ */ (function(PeerErrorType) {
    PeerErrorType["BrowserIncompatible"] = "browser-incompatible";
    PeerErrorType["Disconnected"] = "disconnected";
    PeerErrorType["InvalidID"] = "invalid-id";
    PeerErrorType["InvalidKey"] = "invalid-key";
    PeerErrorType["Network"] = "network";
    PeerErrorType["PeerUnavailable"] = "peer-unavailable";
    PeerErrorType["SslUnavailable"] = "ssl-unavailable";
    PeerErrorType["ServerError"] = "server-error";
    PeerErrorType["SocketError"] = "socket-error";
    PeerErrorType["SocketClosed"] = "socket-closed";
    PeerErrorType["UnavailableID"] = "unavailable-id";
    PeerErrorType["WebRTC"] = "webrtc";
    return PeerErrorType;
  })({});
  var $78455e22dea96b8c$export$7974935686149686 = /* @__PURE__ */ (function(BaseConnectionErrorType) {
    BaseConnectionErrorType["NegotiationFailed"] = "negotiation-failed";
    BaseConnectionErrorType["ConnectionClosed"] = "connection-closed";
    return BaseConnectionErrorType;
  })({});
  var $78455e22dea96b8c$export$49ae800c114df41d = /* @__PURE__ */ (function(DataConnectionErrorType) {
    DataConnectionErrorType["NotOpenYet"] = "not-open-yet";
    DataConnectionErrorType["MessageToBig"] = "message-too-big";
    return DataConnectionErrorType;
  })({});
  var $78455e22dea96b8c$export$89f507cf986a947 = /* @__PURE__ */ (function(SerializationType) {
    SerializationType["Binary"] = "binary";
    SerializationType["BinaryUTF8"] = "binary-utf8";
    SerializationType["JSON"] = "json";
    SerializationType["None"] = "raw";
    return SerializationType;
  })({});
  var $78455e22dea96b8c$export$3b5c4a4b6354f023 = /* @__PURE__ */ (function(SocketEventType) {
    SocketEventType["Message"] = "message";
    SocketEventType["Disconnected"] = "disconnected";
    SocketEventType["Error"] = "error";
    SocketEventType["Close"] = "close";
    return SocketEventType;
  })({});
  var $78455e22dea96b8c$export$adb4a1754da6f10d = /* @__PURE__ */ (function(ServerMessageType) {
    ServerMessageType["Heartbeat"] = "HEARTBEAT";
    ServerMessageType["Candidate"] = "CANDIDATE";
    ServerMessageType["Offer"] = "OFFER";
    ServerMessageType["Answer"] = "ANSWER";
    ServerMessageType["Open"] = "OPEN";
    ServerMessageType["Error"] = "ERROR";
    ServerMessageType["IdTaken"] = "ID-TAKEN";
    ServerMessageType["InvalidKey"] = "INVALID-KEY";
    ServerMessageType["Leave"] = "LEAVE";
    ServerMessageType["Expire"] = "EXPIRE";
    return ServerMessageType;
  })({});
  var $520832d44ba058c8$export$83d89fbfd8236492 = "1.5.5";
  var $8f5bfa60836d261d$export$4798917dbf149b79 = class extends (0, $c4dcfd1d1ea86647$exports.EventEmitter) {
    constructor(secure, host, port, path, key, pingInterval = 5e3) {
      super(), this.pingInterval = pingInterval, this._disconnected = true, this._messagesQueue = [];
      const wsProtocol = secure ? "wss://" : "ws://";
      this._baseUrl = wsProtocol + host + ":" + port + path + "peerjs?key=" + key;
    }
    start(id, token) {
      this._id = id;
      const wsUrl = `${this._baseUrl}&id=${id}&token=${token}`;
      if (!!this._socket || !this._disconnected) return;
      this._socket = new WebSocket(wsUrl + "&version=" + (0, $520832d44ba058c8$export$83d89fbfd8236492));
      this._disconnected = false;
      this._socket.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
          (0, $257947e92926277a$export$2e2bcd8739ae039).log("Server message received:", data);
        } catch (e) {
          (0, $257947e92926277a$export$2e2bcd8739ae039).log("Invalid server message", event.data);
          return;
        }
        this.emit((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Message, data);
      };
      this._socket.onclose = (event) => {
        if (this._disconnected) return;
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Socket closed.", event);
        this._cleanup();
        this._disconnected = true;
        this.emit((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Disconnected);
      };
      this._socket.onopen = () => {
        if (this._disconnected) return;
        this._sendQueuedMessages();
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Socket open");
        this._scheduleHeartbeat();
      };
    }
    _scheduleHeartbeat() {
      this._wsPingTimer = setTimeout(() => {
        this._sendHeartbeat();
      }, this.pingInterval);
    }
    _sendHeartbeat() {
      if (!this._wsOpen()) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Cannot send heartbeat, because socket closed`);
        return;
      }
      const message = JSON.stringify({
        type: (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Heartbeat
      });
      this._socket.send(message);
      this._scheduleHeartbeat();
    }
    /** Is the websocket currently open? */
    _wsOpen() {
      return !!this._socket && this._socket.readyState === 1;
    }
    /** Send queued messages. */
    _sendQueuedMessages() {
      const copiedQueue = [
        ...this._messagesQueue
      ];
      this._messagesQueue = [];
      for (const message of copiedQueue) this.send(message);
    }
    /** Exposed send for DC & Peer. */
    send(data) {
      if (this._disconnected) return;
      if (!this._id) {
        this._messagesQueue.push(data);
        return;
      }
      if (!data.type) {
        this.emit((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Error, "Invalid message");
        return;
      }
      if (!this._wsOpen()) return;
      const message = JSON.stringify(data);
      this._socket.send(message);
    }
    close() {
      if (this._disconnected) return;
      this._cleanup();
      this._disconnected = true;
    }
    _cleanup() {
      if (this._socket) {
        this._socket.onopen = this._socket.onmessage = this._socket.onclose = null;
        this._socket.close();
        this._socket = void 0;
      }
      clearTimeout(this._wsPingTimer);
    }
  };
  var $b82fb8fc0514bfc1$export$89e6bb5ad64bf4a = class {
    constructor(connection) {
      this.connection = connection;
    }
    /** Returns a PeerConnection object set up correctly (for data, media). */
    startConnection(options) {
      const peerConnection = this._startPeerConnection();
      this.connection.peerConnection = peerConnection;
      if (this.connection.type === (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Media && options._stream) this._addTracksToConnection(options._stream, peerConnection);
      if (options.originator) {
        const dataConnection = this.connection;
        const config = {
          ordered: !!options.reliable
        };
        const dataChannel = peerConnection.createDataChannel(dataConnection.label, config);
        dataConnection._initializeDataChannel(dataChannel);
        this._makeOffer();
      } else this.handleSDP("OFFER", options.sdp);
    }
    /** Start a PC. */
    _startPeerConnection() {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Creating RTCPeerConnection.");
      const peerConnection = new RTCPeerConnection(this.connection.provider.options.config);
      this._setupListeners(peerConnection);
      return peerConnection;
    }
    /** Set up various WebRTC listeners. */
    _setupListeners(peerConnection) {
      const peerId = this.connection.peer;
      const connectionId = this.connection.connectionId;
      const connectionType = this.connection.type;
      const provider = this.connection.provider;
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Listening for ICE candidates.");
      peerConnection.onicecandidate = (evt) => {
        if (!evt.candidate || !evt.candidate.candidate) return;
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Received ICE candidates for ${peerId}:`, evt.candidate);
        provider.socket.send({
          type: (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Candidate,
          payload: {
            candidate: evt.candidate,
            type: connectionType,
            connectionId
          },
          dst: peerId
        });
      };
      peerConnection.oniceconnectionstatechange = () => {
        switch (peerConnection.iceConnectionState) {
          case "failed":
            (0, $257947e92926277a$export$2e2bcd8739ae039).log("iceConnectionState is failed, closing connections to " + peerId);
            this.connection.emitError((0, $78455e22dea96b8c$export$7974935686149686).NegotiationFailed, "Negotiation of connection to " + peerId + " failed.");
            this.connection.close();
            break;
          case "closed":
            (0, $257947e92926277a$export$2e2bcd8739ae039).log("iceConnectionState is closed, closing connections to " + peerId);
            this.connection.emitError((0, $78455e22dea96b8c$export$7974935686149686).ConnectionClosed, "Connection to " + peerId + " closed.");
            this.connection.close();
            break;
          case "disconnected":
            (0, $257947e92926277a$export$2e2bcd8739ae039).log("iceConnectionState changed to disconnected on the connection with " + peerId);
            break;
          case "completed":
            peerConnection.onicecandidate = () => {
            };
            break;
        }
        this.connection.emit("iceStateChanged", peerConnection.iceConnectionState);
      };
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Listening for data channel");
      peerConnection.ondatachannel = (evt) => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Received data channel");
        const dataChannel = evt.channel;
        const connection = provider.getConnection(peerId, connectionId);
        connection._initializeDataChannel(dataChannel);
      };
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Listening for remote stream");
      peerConnection.ontrack = (evt) => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Received remote stream");
        const stream = evt.streams[0];
        const connection = provider.getConnection(peerId, connectionId);
        if (connection.type === (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Media) {
          const mediaConnection = connection;
          this._addStreamToMediaConnection(stream, mediaConnection);
        }
      };
    }
    cleanup() {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Cleaning up PeerConnection to " + this.connection.peer);
      const peerConnection = this.connection.peerConnection;
      if (!peerConnection) return;
      this.connection.peerConnection = null;
      peerConnection.onicecandidate = peerConnection.oniceconnectionstatechange = peerConnection.ondatachannel = peerConnection.ontrack = () => {
      };
      const peerConnectionNotClosed = peerConnection.signalingState !== "closed";
      let dataChannelNotClosed = false;
      const dataChannel = this.connection.dataChannel;
      if (dataChannel) dataChannelNotClosed = !!dataChannel.readyState && dataChannel.readyState !== "closed";
      if (peerConnectionNotClosed || dataChannelNotClosed) peerConnection.close();
    }
    async _makeOffer() {
      const peerConnection = this.connection.peerConnection;
      const provider = this.connection.provider;
      try {
        const offer = await peerConnection.createOffer(this.connection.options.constraints);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Created offer.");
        if (this.connection.options.sdpTransform && typeof this.connection.options.sdpTransform === "function") offer.sdp = this.connection.options.sdpTransform(offer.sdp) || offer.sdp;
        try {
          await peerConnection.setLocalDescription(offer);
          (0, $257947e92926277a$export$2e2bcd8739ae039).log("Set localDescription:", offer, `for:${this.connection.peer}`);
          let payload = {
            sdp: offer,
            type: this.connection.type,
            connectionId: this.connection.connectionId,
            metadata: this.connection.metadata
          };
          if (this.connection.type === (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Data) {
            const dataConnection = this.connection;
            payload = {
              ...payload,
              label: dataConnection.label,
              reliable: dataConnection.reliable,
              serialization: dataConnection.serialization
            };
          }
          provider.socket.send({
            type: (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Offer,
            payload,
            dst: this.connection.peer
          });
        } catch (err) {
          if (err != "OperationError: Failed to set local offer sdp: Called in wrong state: kHaveRemoteOffer") {
            provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err);
            (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to setLocalDescription, ", err);
          }
        }
      } catch (err_1) {
        provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err_1);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to createOffer, ", err_1);
      }
    }
    async _makeAnswer() {
      const peerConnection = this.connection.peerConnection;
      const provider = this.connection.provider;
      try {
        const answer = await peerConnection.createAnswer();
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Created answer.");
        if (this.connection.options.sdpTransform && typeof this.connection.options.sdpTransform === "function") answer.sdp = this.connection.options.sdpTransform(answer.sdp) || answer.sdp;
        try {
          await peerConnection.setLocalDescription(answer);
          (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Set localDescription:`, answer, `for:${this.connection.peer}`);
          provider.socket.send({
            type: (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Answer,
            payload: {
              sdp: answer,
              type: this.connection.type,
              connectionId: this.connection.connectionId
            },
            dst: this.connection.peer
          });
        } catch (err) {
          provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err);
          (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to setLocalDescription, ", err);
        }
      } catch (err_1) {
        provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err_1);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to create answer, ", err_1);
      }
    }
    /** Handle an SDP. */
    async handleSDP(type, sdp2) {
      sdp2 = new RTCSessionDescription(sdp2);
      const peerConnection = this.connection.peerConnection;
      const provider = this.connection.provider;
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Setting remote description", sdp2);
      const self = this;
      try {
        await peerConnection.setRemoteDescription(sdp2);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Set remoteDescription:${type} for:${this.connection.peer}`);
        if (type === "OFFER") await self._makeAnswer();
      } catch (err) {
        provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to setRemoteDescription, ", err);
      }
    }
    /** Handle a candidate. */
    async handleCandidate(ice) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`handleCandidate:`, ice);
      try {
        await this.connection.peerConnection.addIceCandidate(ice);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Added ICE candidate for:${this.connection.peer}`);
      } catch (err) {
        this.connection.provider.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).WebRTC, err);
        (0, $257947e92926277a$export$2e2bcd8739ae039).log("Failed to handleCandidate, ", err);
      }
    }
    _addTracksToConnection(stream, peerConnection) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`add tracks from stream ${stream.id} to peer connection`);
      if (!peerConnection.addTrack) return (0, $257947e92926277a$export$2e2bcd8739ae039).error(`Your browser does't support RTCPeerConnection#addTrack. Ignored.`);
      stream.getTracks().forEach((track) => {
        peerConnection.addTrack(track, stream);
      });
    }
    _addStreamToMediaConnection(stream, mediaConnection) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`add stream ${stream.id} to media connection ${mediaConnection.connectionId}`);
      mediaConnection.addStream(stream);
    }
  };
  var $23779d1881157a18$export$6a678e589c8a4542 = class extends (0, $c4dcfd1d1ea86647$exports.EventEmitter) {
    /**
    * Emits a typed error message.
    *
    * @internal
    */
    emitError(type, err) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).error("Error:", err);
      this.emit("error", new $23779d1881157a18$export$98871882f492de82(`${type}`, err));
    }
  };
  var $23779d1881157a18$export$98871882f492de82 = class extends Error {
    /**
    * @internal
    */
    constructor(type, err) {
      if (typeof err === "string") super(err);
      else {
        super();
        Object.assign(this, err);
      }
      this.type = type;
    }
  };
  var $5045192fc6d387ba$export$23a2a68283c24d80 = class extends (0, $23779d1881157a18$export$6a678e589c8a4542) {
    /**
    * Whether the media connection is active (e.g. your call has been answered).
    * You can check this if you want to set a maximum wait time for a one-sided call.
    */
    get open() {
      return this._open;
    }
    constructor(peer, provider, options) {
      super(), this.peer = peer, this.provider = provider, this.options = options, this._open = false;
      this.metadata = options.metadata;
    }
  };
  var __;
  var _$5c1d08c7c57da9a3$export$4a84e95a2324ac29 = class _$5c1d08c7c57da9a3$export$4a84e95a2324ac29 extends (0, $5045192fc6d387ba$export$23a2a68283c24d80) {
    /**
    * For media connections, this is always 'media'.
    */
    get type() {
      return (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Media;
    }
    get localStream() {
      return this._localStream;
    }
    get remoteStream() {
      return this._remoteStream;
    }
    constructor(peerId, provider, options) {
      super(peerId, provider, options);
      this._localStream = this.options._stream;
      this.connectionId = this.options.connectionId || _$5c1d08c7c57da9a3$export$4a84e95a2324ac29.ID_PREFIX + (0, $4f4134156c446392$export$7debb50ef11d5e0b).randomToken();
      this._negotiator = new (0, $b82fb8fc0514bfc1$export$89e6bb5ad64bf4a)(this);
      if (this._localStream) this._negotiator.startConnection({
        _stream: this._localStream,
        originator: true
      });
    }
    /** Called by the Negotiator when the DataChannel is ready. */
    _initializeDataChannel(dc) {
      this.dataChannel = dc;
      this.dataChannel.onopen = () => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} dc connection success`);
        this.emit("willCloseOnRemote");
      };
      this.dataChannel.onclose = () => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} dc closed for:`, this.peer);
        this.close();
      };
    }
    addStream(remoteStream) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log("Receiving stream", remoteStream);
      this._remoteStream = remoteStream;
      super.emit("stream", remoteStream);
    }
    /**
    * @internal
    */
    handleMessage(message) {
      const type = message.type;
      const payload = message.payload;
      switch (message.type) {
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Answer:
          this._negotiator.handleSDP(type, payload.sdp);
          this._open = true;
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Candidate:
          this._negotiator.handleCandidate(payload.candidate);
          break;
        default:
          (0, $257947e92926277a$export$2e2bcd8739ae039).warn(`Unrecognized message type:${type} from peer:${this.peer}`);
          break;
      }
    }
    /**
         * When receiving a {@apilink PeerEvents | `call`} event on a peer, you can call
         * `answer` on the media connection provided by the callback to accept the call
         * and optionally send your own media stream.
    
         *
         * @param stream A WebRTC media stream.
         * @param options
         * @returns
         */
    answer(stream, options = {}) {
      if (this._localStream) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).warn("Local stream already exists on this MediaConnection. Are you answering a call twice?");
        return;
      }
      this._localStream = stream;
      if (options && options.sdpTransform) this.options.sdpTransform = options.sdpTransform;
      this._negotiator.startConnection({
        ...this.options._payload,
        _stream: stream
      });
      const messages = this.provider._getMessages(this.connectionId);
      for (const message of messages) this.handleMessage(message);
      this._open = true;
    }
    /**
    * Exposed functionality for users.
    */
    /**
    * Closes the media connection.
    */
    close() {
      if (this._negotiator) {
        this._negotiator.cleanup();
        this._negotiator = null;
      }
      this._localStream = null;
      this._remoteStream = null;
      if (this.provider) {
        this.provider._removeConnection(this);
        this.provider = null;
      }
      if (this.options && this.options._stream) this.options._stream = null;
      if (!this.open) return;
      this._open = false;
      super.emit("close");
    }
  };
  __ = new WeakMap();
  __privateAdd(_$5c1d08c7c57da9a3$export$4a84e95a2324ac29, __, _$5c1d08c7c57da9a3$export$4a84e95a2324ac29.ID_PREFIX = "mc_");
  var $5c1d08c7c57da9a3$export$4a84e95a2324ac29 = _$5c1d08c7c57da9a3$export$4a84e95a2324ac29;
  var $abf266641927cd89$export$2c4e825dc9120f87 = class {
    constructor(_options) {
      this._options = _options;
    }
    _buildRequest(method) {
      const protocol = this._options.secure ? "https" : "http";
      const { host, port, path, key } = this._options;
      const url = new URL(`${protocol}://${host}:${port}${path}${key}/${method}`);
      url.searchParams.set("ts", `${Date.now()}${Math.random()}`);
      url.searchParams.set("version", (0, $520832d44ba058c8$export$83d89fbfd8236492));
      return fetch(url.href, {
        referrerPolicy: this._options.referrerPolicy
      });
    }
    /** Get a unique ID from the server via XHR and initialize with it. */
    async retrieveId() {
      try {
        const response = await this._buildRequest("id");
        if (response.status !== 200) throw new Error(`Error. Status:${response.status}`);
        return response.text();
      } catch (error) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).error("Error retrieving ID", error);
        let pathError = "";
        if (this._options.path === "/" && this._options.host !== (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_HOST) pathError = " If you passed in a `path` to your self-hosted PeerServer, you'll also need to pass in that same path when creating a new Peer.";
        throw new Error("Could not get an ID from the server." + pathError);
      }
    }
    /** @deprecated */
    async listAllPeers() {
      try {
        const response = await this._buildRequest("peers");
        if (response.status !== 200) {
          if (response.status === 401) {
            let helpfulError = "";
            if (this._options.host === (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_HOST) helpfulError = "It looks like you're using the cloud server. You can email team@peerjs.com to enable peer listing for your API key.";
            else helpfulError = "You need to enable `allow_discovery` on your self-hosted PeerServer to use this feature.";
            throw new Error("It doesn't look like you have permission to list peers IDs. " + helpfulError);
          }
          throw new Error(`Error. Status:${response.status}`);
        }
        return response.json();
      } catch (error) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).error("Error retrieving list peers", error);
        throw new Error("Could not get list peers from the server." + error);
      }
    }
  };
  var __2, __22;
  var _$6366c4ca161bc297$export$d365f7ad9d7df9c9 = class _$6366c4ca161bc297$export$d365f7ad9d7df9c9 extends (0, $5045192fc6d387ba$export$23a2a68283c24d80) {
    get type() {
      return (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Data;
    }
    constructor(peerId, provider, options) {
      super(peerId, provider, options);
      this.connectionId = this.options.connectionId || _$6366c4ca161bc297$export$d365f7ad9d7df9c9.ID_PREFIX + (0, $0e5fd1585784c252$export$4e61f672936bec77)();
      this.label = this.options.label || this.connectionId;
      this.reliable = !!this.options.reliable;
      this._negotiator = new (0, $b82fb8fc0514bfc1$export$89e6bb5ad64bf4a)(this);
      this._negotiator.startConnection(this.options._payload || {
        originator: true,
        reliable: this.reliable
      });
    }
    /** Called by the Negotiator when the DataChannel is ready. */
    _initializeDataChannel(dc) {
      this.dataChannel = dc;
      this.dataChannel.onopen = () => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} dc connection success`);
        this._open = true;
        this.emit("open");
      };
      this.dataChannel.onmessage = (e) => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} dc onmessage:`, e.data);
      };
      this.dataChannel.onclose = () => {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} dc closed for:`, this.peer);
        this.close();
      };
    }
    /**
    * Exposed functionality for users.
    */
    /** Allows user to close connection. */
    close(options) {
      if (options?.flush) {
        this.send({
          __peerData: {
            type: "close"
          }
        });
        return;
      }
      if (this._negotiator) {
        this._negotiator.cleanup();
        this._negotiator = null;
      }
      if (this.provider) {
        this.provider._removeConnection(this);
        this.provider = null;
      }
      if (this.dataChannel) {
        this.dataChannel.onopen = null;
        this.dataChannel.onmessage = null;
        this.dataChannel.onclose = null;
        this.dataChannel = null;
      }
      if (!this.open) return;
      this._open = false;
      super.emit("close");
    }
    /** Allows user to send data. */
    send(data, chunked = false) {
      if (!this.open) {
        this.emitError((0, $78455e22dea96b8c$export$49ae800c114df41d).NotOpenYet, "Connection is not open. You should listen for the `open` event before sending messages.");
        return;
      }
      return this._send(data, chunked);
    }
    async handleMessage(message) {
      const payload = message.payload;
      switch (message.type) {
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Answer:
          await this._negotiator.handleSDP(message.type, payload.sdp);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Candidate:
          await this._negotiator.handleCandidate(payload.candidate);
          break;
        default:
          (0, $257947e92926277a$export$2e2bcd8739ae039).warn("Unrecognized message type:", message.type, "from peer:", this.peer);
          break;
      }
    }
  };
  __2 = new WeakMap();
  __22 = new WeakMap();
  __privateAdd(_$6366c4ca161bc297$export$d365f7ad9d7df9c9, __2, _$6366c4ca161bc297$export$d365f7ad9d7df9c9.ID_PREFIX = "dc_");
  __privateAdd(_$6366c4ca161bc297$export$d365f7ad9d7df9c9, __22, _$6366c4ca161bc297$export$d365f7ad9d7df9c9.MAX_BUFFERED_AMOUNT = 8388608);
  var $6366c4ca161bc297$export$d365f7ad9d7df9c9 = _$6366c4ca161bc297$export$d365f7ad9d7df9c9;
  var $a229bedbcaa6ca23$export$ff7c9d4c11d94e8b = class extends (0, $6366c4ca161bc297$export$d365f7ad9d7df9c9) {
    get bufferSize() {
      return this._bufferSize;
    }
    _initializeDataChannel(dc) {
      super._initializeDataChannel(dc);
      this.dataChannel.binaryType = "arraybuffer";
      this.dataChannel.addEventListener("message", (e) => this._handleDataMessage(e));
    }
    _bufferedSend(msg) {
      if (this._buffering || !this._trySend(msg)) {
        this._buffer.push(msg);
        this._bufferSize = this._buffer.length;
      }
    }
    // Returns true if the send succeeds.
    _trySend(msg) {
      if (!this.open) return false;
      if (this.dataChannel.bufferedAmount > (0, $6366c4ca161bc297$export$d365f7ad9d7df9c9).MAX_BUFFERED_AMOUNT) {
        this._buffering = true;
        setTimeout(() => {
          this._buffering = false;
          this._tryBuffer();
        }, 50);
        return false;
      }
      try {
        this.dataChannel.send(msg);
      } catch (e) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).error(`DC#:${this.connectionId} Error when sending:`, e);
        this._buffering = true;
        this.close();
        return false;
      }
      return true;
    }
    // Try to send the first message in the buffer.
    _tryBuffer() {
      if (!this.open) return;
      if (this._buffer.length === 0) return;
      const msg = this._buffer[0];
      if (this._trySend(msg)) {
        this._buffer.shift();
        this._bufferSize = this._buffer.length;
        this._tryBuffer();
      }
    }
    close(options) {
      if (options?.flush) {
        this.send({
          __peerData: {
            type: "close"
          }
        });
        return;
      }
      this._buffer = [];
      this._bufferSize = 0;
      super.close();
    }
    constructor(...args) {
      super(...args), this._buffer = [], this._bufferSize = 0, this._buffering = false;
    }
  };
  var $9fcfddb3ae148f88$export$f0a5a64d5bb37108 = class extends (0, $a229bedbcaa6ca23$export$ff7c9d4c11d94e8b) {
    close(options) {
      super.close(options);
      this._chunkedData = {};
    }
    constructor(peerId, provider, options) {
      super(peerId, provider, options), this.chunker = new (0, $fcbcc7538a6776d5$export$f1c5f4c9cb95390b)(), this.serialization = (0, $78455e22dea96b8c$export$89f507cf986a947).Binary, this._chunkedData = {};
    }
    // Handles a DataChannel message.
    _handleDataMessage({ data }) {
      const deserializedData = (0, $0cfd7828ad59115f$export$417857010dc9287f)(data);
      const peerData = deserializedData["__peerData"];
      if (peerData) {
        if (peerData.type === "close") {
          this.close();
          return;
        }
        this._handleChunk(deserializedData);
        return;
      }
      this.emit("data", deserializedData);
    }
    _handleChunk(data) {
      const id = data.__peerData;
      const chunkInfo = this._chunkedData[id] || {
        data: [],
        count: 0,
        total: data.total
      };
      chunkInfo.data[data.n] = new Uint8Array(data.data);
      chunkInfo.count++;
      this._chunkedData[id] = chunkInfo;
      if (chunkInfo.total === chunkInfo.count) {
        delete this._chunkedData[id];
        const data2 = (0, $fcbcc7538a6776d5$export$52c89ebcdc4f53f2)(chunkInfo.data);
        this._handleDataMessage({
          data: data2
        });
      }
    }
    _send(data, chunked) {
      const blob = (0, $0cfd7828ad59115f$export$2a703dbb0cb35339)(data);
      if (blob instanceof Promise) return this._send_blob(blob);
      if (!chunked && blob.byteLength > this.chunker.chunkedMTU) {
        this._sendChunks(blob);
        return;
      }
      this._bufferedSend(blob);
    }
    async _send_blob(blobPromise) {
      const blob = await blobPromise;
      if (blob.byteLength > this.chunker.chunkedMTU) {
        this._sendChunks(blob);
        return;
      }
      this._bufferedSend(blob);
    }
    _sendChunks(blob) {
      const blobs = this.chunker.chunk(blob);
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`DC#${this.connectionId} Try to send ${blobs.length} chunks...`);
      for (const blob2 of blobs) this.send(blob2, true);
    }
  };
  var $bbaee3f15f714663$export$6f88fe47d32c9c94 = class extends (0, $a229bedbcaa6ca23$export$ff7c9d4c11d94e8b) {
    _handleDataMessage({ data }) {
      super.emit("data", data);
    }
    _send(data, _chunked) {
      this._bufferedSend(data);
    }
    constructor(...args) {
      super(...args), this.serialization = (0, $78455e22dea96b8c$export$89f507cf986a947).None;
    }
  };
  var $817f931e3f9096cf$export$48880ac635f47186 = class extends (0, $a229bedbcaa6ca23$export$ff7c9d4c11d94e8b) {
    // Handles a DataChannel message.
    _handleDataMessage({ data }) {
      const deserializedData = this.parse(this.decoder.decode(data));
      const peerData = deserializedData["__peerData"];
      if (peerData && peerData.type === "close") {
        this.close();
        return;
      }
      this.emit("data", deserializedData);
    }
    _send(data, _chunked) {
      const encodedData = this.encoder.encode(this.stringify(data));
      if (encodedData.byteLength >= (0, $4f4134156c446392$export$7debb50ef11d5e0b).chunkedMTU) {
        this.emitError((0, $78455e22dea96b8c$export$49ae800c114df41d).MessageToBig, "Message too big for JSON channel");
        return;
      }
      this._bufferedSend(encodedData);
    }
    constructor(...args) {
      super(...args), this.serialization = (0, $78455e22dea96b8c$export$89f507cf986a947).JSON, this.encoder = new TextEncoder(), this.decoder = new TextDecoder(), this.stringify = JSON.stringify, this.parse = JSON.parse;
    }
  };
  var __3;
  var _$416260bce337df90$export$ecd1fc136c422448 = class _$416260bce337df90$export$ecd1fc136c422448 extends (0, $23779d1881157a18$export$6a678e589c8a4542) {
    /**
    * The brokering ID of this peer
    *
    * If no ID was specified in {@apilink Peer | the constructor},
    * this will be `undefined` until the {@apilink PeerEvents | `open`} event is emitted.
    */
    get id() {
      return this._id;
    }
    get options() {
      return this._options;
    }
    get open() {
      return this._open;
    }
    /**
    * @internal
    */
    get socket() {
      return this._socket;
    }
    /**
    * A hash of all connections associated with this peer, keyed by the remote peer's ID.
    * @deprecated
    * Return type will change from Object to Map<string,[]>
    */
    get connections() {
      const plainConnections = /* @__PURE__ */ Object.create(null);
      for (const [k, v] of this._connections) plainConnections[k] = v;
      return plainConnections;
    }
    /**
    * true if this peer and all of its connections can no longer be used.
    */
    get destroyed() {
      return this._destroyed;
    }
    /**
    * false if there is an active connection to the PeerServer.
    */
    get disconnected() {
      return this._disconnected;
    }
    constructor(id, options) {
      super(), this._serializers = {
        raw: (0, $bbaee3f15f714663$export$6f88fe47d32c9c94),
        json: (0, $817f931e3f9096cf$export$48880ac635f47186),
        binary: (0, $9fcfddb3ae148f88$export$f0a5a64d5bb37108),
        "binary-utf8": (0, $9fcfddb3ae148f88$export$f0a5a64d5bb37108),
        default: (0, $9fcfddb3ae148f88$export$f0a5a64d5bb37108)
      }, this._id = null, this._lastServerId = null, // States.
      this._destroyed = false, this._disconnected = false, this._open = false, this._connections = /* @__PURE__ */ new Map(), this._lostMessages = /* @__PURE__ */ new Map();
      let userId;
      if (id && id.constructor == Object) options = id;
      else if (id) userId = id.toString();
      options = {
        debug: 0,
        host: (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_HOST,
        port: (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_PORT,
        path: "/",
        key: _$416260bce337df90$export$ecd1fc136c422448.DEFAULT_KEY,
        token: (0, $4f4134156c446392$export$7debb50ef11d5e0b).randomToken(),
        config: (0, $4f4134156c446392$export$7debb50ef11d5e0b).defaultConfig,
        referrerPolicy: "strict-origin-when-cross-origin",
        serializers: {},
        ...options
      };
      this._options = options;
      this._serializers = {
        ...this._serializers,
        ...this.options.serializers
      };
      if (this._options.host === "/") this._options.host = window.location.hostname;
      if (this._options.path) {
        if (this._options.path[0] !== "/") this._options.path = "/" + this._options.path;
        if (this._options.path[this._options.path.length - 1] !== "/") this._options.path += "/";
      }
      if (this._options.secure === void 0 && this._options.host !== (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_HOST) this._options.secure = (0, $4f4134156c446392$export$7debb50ef11d5e0b).isSecure();
      else if (this._options.host == (0, $4f4134156c446392$export$7debb50ef11d5e0b).CLOUD_HOST) this._options.secure = true;
      if (this._options.logFunction) (0, $257947e92926277a$export$2e2bcd8739ae039).setLogFunction(this._options.logFunction);
      (0, $257947e92926277a$export$2e2bcd8739ae039).logLevel = this._options.debug || 0;
      this._api = new (0, $abf266641927cd89$export$2c4e825dc9120f87)(options);
      this._socket = this._createServerConnection();
      if (!(0, $4f4134156c446392$export$7debb50ef11d5e0b).supports.audioVideo && !(0, $4f4134156c446392$export$7debb50ef11d5e0b).supports.data) {
        this._delayedAbort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).BrowserIncompatible, "The current browser does not support WebRTC");
        return;
      }
      if (!!userId && !(0, $4f4134156c446392$export$7debb50ef11d5e0b).validateId(userId)) {
        this._delayedAbort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).InvalidID, `ID "${userId}" is invalid`);
        return;
      }
      if (userId) this._initialize(userId);
      else this._api.retrieveId().then((id2) => this._initialize(id2)).catch((error) => this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).ServerError, error));
    }
    _createServerConnection() {
      const socket = new (0, $8f5bfa60836d261d$export$4798917dbf149b79)(this._options.secure, this._options.host, this._options.port, this._options.path, this._options.key, this._options.pingInterval);
      socket.on((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Message, (data) => {
        this._handleMessage(data);
      });
      socket.on((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Error, (error) => {
        this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).SocketError, error);
      });
      socket.on((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Disconnected, () => {
        if (this.disconnected) return;
        this.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).Network, "Lost connection to server.");
        this.disconnect();
      });
      socket.on((0, $78455e22dea96b8c$export$3b5c4a4b6354f023).Close, () => {
        if (this.disconnected) return;
        this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).SocketClosed, "Underlying socket is already closed.");
      });
      return socket;
    }
    /** Initialize a connection with the server. */
    _initialize(id) {
      this._id = id;
      this.socket.start(id, this._options.token);
    }
    /** Handles messages from the server. */
    _handleMessage(message) {
      const type = message.type;
      const payload = message.payload;
      const peerId = message.src;
      switch (type) {
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Open:
          this._lastServerId = this.id;
          this._open = true;
          this.emit("open", this.id);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Error:
          this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).ServerError, payload.msg);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).IdTaken:
          this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).UnavailableID, `ID "${this.id}" is taken`);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).InvalidKey:
          this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).InvalidKey, `API KEY "${this._options.key}" is invalid`);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Leave:
          (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Received leave message from ${peerId}`);
          this._cleanupPeer(peerId);
          this._connections.delete(peerId);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Expire:
          this.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).PeerUnavailable, `Could not connect to peer ${peerId}`);
          break;
        case (0, $78455e22dea96b8c$export$adb4a1754da6f10d).Offer: {
          const connectionId = payload.connectionId;
          let connection = this.getConnection(peerId, connectionId);
          if (connection) {
            connection.close();
            (0, $257947e92926277a$export$2e2bcd8739ae039).warn(`Offer received for existing Connection ID:${connectionId}`);
          }
          if (payload.type === (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Media) {
            const mediaConnection = new (0, $5c1d08c7c57da9a3$export$4a84e95a2324ac29)(peerId, this, {
              connectionId,
              _payload: payload,
              metadata: payload.metadata
            });
            connection = mediaConnection;
            this._addConnection(peerId, connection);
            this.emit("call", mediaConnection);
          } else if (payload.type === (0, $78455e22dea96b8c$export$3157d57b4135e3bc).Data) {
            const dataConnection = new this._serializers[payload.serialization](peerId, this, {
              connectionId,
              _payload: payload,
              metadata: payload.metadata,
              label: payload.label,
              serialization: payload.serialization,
              reliable: payload.reliable
            });
            connection = dataConnection;
            this._addConnection(peerId, connection);
            this.emit("connection", dataConnection);
          } else {
            (0, $257947e92926277a$export$2e2bcd8739ae039).warn(`Received malformed connection type:${payload.type}`);
            return;
          }
          const messages = this._getMessages(connectionId);
          for (const message2 of messages) connection.handleMessage(message2);
          break;
        }
        default: {
          if (!payload) {
            (0, $257947e92926277a$export$2e2bcd8739ae039).warn(`You received a malformed message from ${peerId} of type ${type}`);
            return;
          }
          const connectionId = payload.connectionId;
          const connection = this.getConnection(peerId, connectionId);
          if (connection && connection.peerConnection)
            connection.handleMessage(message);
          else if (connectionId)
            this._storeMessage(connectionId, message);
          else (0, $257947e92926277a$export$2e2bcd8739ae039).warn("You received an unrecognized message:", message);
          break;
        }
      }
    }
    /** Stores messages without a set up connection, to be claimed later. */
    _storeMessage(connectionId, message) {
      if (!this._lostMessages.has(connectionId)) this._lostMessages.set(connectionId, []);
      this._lostMessages.get(connectionId).push(message);
    }
    /**
    * Retrieve messages from lost message store
    * @internal
    */
    //TODO Change it to private
    _getMessages(connectionId) {
      const messages = this._lostMessages.get(connectionId);
      if (messages) {
        this._lostMessages.delete(connectionId);
        return messages;
      }
      return [];
    }
    /**
    * Connects to the remote peer specified by id and returns a data connection.
    * @param peer The brokering ID of the remote peer (their {@apilink Peer.id}).
    * @param options for specifying details about Peer Connection
    */
    connect(peer, options = {}) {
      options = {
        serialization: "default",
        ...options
      };
      if (this.disconnected) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).warn("You cannot connect to a new Peer because you called .disconnect() on this Peer and ended your connection with the server. You can create a new Peer to reconnect, or call reconnect on this peer if you believe its ID to still be available.");
        this.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).Disconnected, "Cannot connect to new Peer after disconnecting from server.");
        return;
      }
      const dataConnection = new this._serializers[options.serialization](peer, this, options);
      this._addConnection(peer, dataConnection);
      return dataConnection;
    }
    /**
    * Calls the remote peer specified by id and returns a media connection.
    * @param peer The brokering ID of the remote peer (their peer.id).
    * @param stream The caller's media stream
    * @param options Metadata associated with the connection, passed in by whoever initiated the connection.
    */
    call(peer, stream, options = {}) {
      if (this.disconnected) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).warn("You cannot connect to a new Peer because you called .disconnect() on this Peer and ended your connection with the server. You can create a new Peer to reconnect.");
        this.emitError((0, $78455e22dea96b8c$export$9547aaa2e39030ff).Disconnected, "Cannot connect to new Peer after disconnecting from server.");
        return;
      }
      if (!stream) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).error("To call a peer, you must provide a stream from your browser's `getUserMedia`.");
        return;
      }
      const mediaConnection = new (0, $5c1d08c7c57da9a3$export$4a84e95a2324ac29)(peer, this, {
        ...options,
        _stream: stream
      });
      this._addConnection(peer, mediaConnection);
      return mediaConnection;
    }
    /** Add a data/media connection to this peer. */
    _addConnection(peerId, connection) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`add connection ${connection.type}:${connection.connectionId} to peerId:${peerId}`);
      if (!this._connections.has(peerId)) this._connections.set(peerId, []);
      this._connections.get(peerId).push(connection);
    }
    //TODO should be private
    _removeConnection(connection) {
      const connections = this._connections.get(connection.peer);
      if (connections) {
        const index = connections.indexOf(connection);
        if (index !== -1) connections.splice(index, 1);
      }
      this._lostMessages.delete(connection.connectionId);
    }
    /** Retrieve a data/media connection for this peer. */
    getConnection(peerId, connectionId) {
      const connections = this._connections.get(peerId);
      if (!connections) return null;
      for (const connection of connections) {
        if (connection.connectionId === connectionId) return connection;
      }
      return null;
    }
    _delayedAbort(type, message) {
      setTimeout(() => {
        this._abort(type, message);
      }, 0);
    }
    /**
    * Emits an error message and destroys the Peer.
    * The Peer is not destroyed if it's in a disconnected state, in which case
    * it retains its disconnected state and its existing connections.
    */
    _abort(type, message) {
      (0, $257947e92926277a$export$2e2bcd8739ae039).error("Aborting!");
      this.emitError(type, message);
      if (!this._lastServerId) this.destroy();
      else this.disconnect();
    }
    /**
    * Destroys the Peer: closes all active connections as well as the connection
    * to the server.
    *
    * :::caution
    * This cannot be undone; the respective peer object will no longer be able
    * to create or receive any connections, its ID will be forfeited on the server,
    * and all of its data and media connections will be closed.
    * :::
    */
    destroy() {
      if (this.destroyed) return;
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Destroy peer with ID:${this.id}`);
      this.disconnect();
      this._cleanup();
      this._destroyed = true;
      this.emit("close");
    }
    /** Disconnects every connection on this peer. */
    _cleanup() {
      for (const peerId of this._connections.keys()) {
        this._cleanupPeer(peerId);
        this._connections.delete(peerId);
      }
      this.socket.removeAllListeners();
    }
    /** Closes all connections to this peer. */
    _cleanupPeer(peerId) {
      const connections = this._connections.get(peerId);
      if (!connections) return;
      for (const connection of connections) connection.close();
    }
    /**
    * Disconnects the Peer's connection to the PeerServer. Does not close any
    *  active connections.
    * Warning: The peer can no longer create or accept connections after being
    *  disconnected. It also cannot reconnect to the server.
    */
    disconnect() {
      if (this.disconnected) return;
      const currentId = this.id;
      (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Disconnect peer with ID:${currentId}`);
      this._disconnected = true;
      this._open = false;
      this.socket.close();
      this._lastServerId = currentId;
      this._id = null;
      this.emit("disconnected", currentId);
    }
    /** Attempts to reconnect with the same ID.
    *
    * Only {@apilink Peer.disconnect | disconnected peers} can be reconnected.
    * Destroyed peers cannot be reconnected.
    * If the connection fails (as an example, if the peer's old ID is now taken),
    * the peer's existing connections will not close, but any associated errors events will fire.
    */
    reconnect() {
      if (this.disconnected && !this.destroyed) {
        (0, $257947e92926277a$export$2e2bcd8739ae039).log(`Attempting reconnection to server with ID ${this._lastServerId}`);
        this._disconnected = false;
        this._initialize(this._lastServerId);
      } else if (this.destroyed) throw new Error("This peer cannot reconnect to the server. It has already been destroyed.");
      else if (!this.disconnected && !this.open)
        (0, $257947e92926277a$export$2e2bcd8739ae039).error("In a hurry? We're still trying to make the initial connection!");
      else throw new Error(`Peer ${this.id} cannot reconnect because it is not disconnected from the server!`);
    }
    /**
    * Get a list of available peer IDs. If you're running your own server, you'll
    * want to set allow_discovery: true in the PeerServer options. If you're using
    * the cloud server, email team@peerjs.com to get the functionality enabled for
    * your key.
    */
    listAllPeers(cb = (_) => {
    }) {
      this._api.listAllPeers().then((peers) => cb(peers)).catch((error) => this._abort((0, $78455e22dea96b8c$export$9547aaa2e39030ff).ServerError, error));
    }
  };
  __3 = new WeakMap();
  __privateAdd(_$416260bce337df90$export$ecd1fc136c422448, __3, _$416260bce337df90$export$ecd1fc136c422448.DEFAULT_KEY = "peerjs");
  var $416260bce337df90$export$ecd1fc136c422448 = _$416260bce337df90$export$ecd1fc136c422448;
  var $dd0187d7f28e386f$export$2e2bcd8739ae039 = (0, $416260bce337df90$export$ecd1fc136c422448);

  // src/protocol.ts
  var PROTOCOL_VERSION = 4;
  var MATCH_PEER_PREFIX = "wargame-v4-";
  var MATCH_CODE_LENGTH = 6;
  var MATCH_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function generateMatchCode(random = Math.random) {
    let code = "";
    for (let index = 0; index < MATCH_CODE_LENGTH; index += 1) {
      const pick = Math.floor(random() * MATCH_CODE_ALPHABET.length);
      code += MATCH_CODE_ALPHABET.charAt((pick % MATCH_CODE_ALPHABET.length + MATCH_CODE_ALPHABET.length) % MATCH_CODE_ALPHABET.length);
    }
    return code;
  }
  function normalizeMatchCode(value) {
    return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }
  function isValidMatchCode(value) {
    const code = normalizeMatchCode(value);
    if (code.length !== MATCH_CODE_LENGTH) return false;
    for (const character of code) {
      if (!MATCH_CODE_ALPHABET.includes(character)) return false;
    }
    return true;
  }
  function matchCodeFromInput(value) {
    const code = normalizeMatchCode(value);
    return isValidMatchCode(code) ? code : null;
  }
  function matchPeerId(code) {
    return `${MATCH_PEER_PREFIX}${normalizeMatchCode(code)}`;
  }
  function buildInviteUrl(href, code) {
    const url = new URL(href);
    url.searchParams.set("join", normalizeMatchCode(code));
    url.hash = "";
    return url.toString();
  }
  function isHeartbeatMessage(value) {
    return value.t === "ping" || value.t === "sleep" || value.t === "wake";
  }
  function isRecord(value) {
    return typeof value === "object" && value !== null;
  }
  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }
  function isShortString(value) {
    return typeof value === "string" && value.length > 0 && value.length <= 64;
  }
  function isPlayerId(value) {
    return value === "top" || value === "bottom";
  }
  function isWinner(value) {
    return value === "top" || value === "bottom" || value === "draw";
  }
  function isScoreRecord(value) {
    if (!isRecord(value)) return false;
    return typeof value.top === "number" && Number.isSafeInteger(value.top) && value.top >= 0 && typeof value.bottom === "number" && Number.isSafeInteger(value.bottom) && value.bottom >= 0;
  }
  function isTokenType(value) {
    return typeof value === "string" && TOKEN_TYPES.includes(value);
  }
  function parseCoord(value) {
    if (!isRecord(value)) return null;
    const { row, col } = value;
    if (typeof row !== "number" || typeof col !== "number") return null;
    if (!Number.isSafeInteger(row) || !Number.isSafeInteger(col)) return null;
    if (row < -1 || row > 32 || col < -1 || col > 32) return null;
    return { row, col };
  }
  function parseManoeuvre(value) {
    if (!isRecord(value)) return null;
    switch (value.kind) {
      case "pawnMove": {
        if (!isShortString(value.pawnId)) return null;
        const to = parseCoord(value.to);
        if (!to) return null;
        return { kind: "pawnMove", pawnId: value.pawnId, to };
      }
      case "tokenActivate": {
        if (!isShortString(value.pawnId) || !isShortString(value.tokenId)) return null;
        const action = {
          kind: "tokenActivate",
          pawnId: value.pawnId,
          tokenId: value.tokenId
        };
        if (value.to !== void 0) {
          const to = parseCoord(value.to);
          if (!to) return null;
          action.to = to;
        }
        if (value.targetPawnId !== void 0) {
          if (!isShortString(value.targetPawnId)) return null;
          action.targetPawnId = value.targetPawnId;
        }
        return action;
      }
      case "tokenPlace":
      case "tokenStep": {
        if (!isShortString(value.tokenId)) return null;
        const to = parseCoord(value.to);
        if (!to) return null;
        return { kind: value.kind, tokenId: value.tokenId, to };
      }
      case "tokenFlip": {
        if (!isShortString(value.tokenId)) return null;
        return { kind: "tokenFlip", tokenId: value.tokenId };
      }
      case "tokenSwap": {
        if (!isShortString(value.tokenId) || !isShortString(value.withTokenId)) return null;
        return { kind: "tokenSwap", tokenId: value.tokenId, withTokenId: value.withTokenId };
      }
      default:
        return null;
    }
  }
  function isPawn(value) {
    if (!isRecord(value)) return false;
    return isShortString(value.id) && isPlayerId(value.owner) && typeof value.row === "number" && Number.isSafeInteger(value.row) && value.row >= 0 && value.row <= 32 && typeof value.col === "number" && Number.isSafeInteger(value.col) && value.col >= 0 && value.col <= 32 && isFiniteNumber(value.charges);
  }
  function isActionToken(value) {
    if (!isRecord(value)) return false;
    if (!isShortString(value.id) || !isTokenType(value.type) || !isPlayerId(value.owner) || typeof value.consumed !== "boolean") {
      return false;
    }
    if (value.location === "hand") return value.row === null && value.col === null;
    if (value.location !== "board") return false;
    return typeof value.row === "number" && Number.isSafeInteger(value.row) && value.row >= -1 && value.row <= 32 && typeof value.col === "number" && Number.isSafeInteger(value.col) && value.col >= -1 && value.col <= 32;
  }
  function isGameState(value) {
    if (!isRecord(value)) return false;
    if (!Array.isArray(value.pawns) || !value.pawns.every(isPawn)) return false;
    if (!Array.isArray(value.tokens) || !value.tokens.every(isActionToken)) return false;
    if (!Array.isArray(value.changedPawnIds) || !value.changedPawnIds.every(isShortString)) {
      return false;
    }
    if (!isPlayerId(value.currentPlayer)) return false;
    if (!Number.isSafeInteger(value.manoeuvresLeft) || value.manoeuvresLeft < 0) {
      return false;
    }
    if (value.winner !== null && !isWinner(value.winner)) return false;
    if (!isScoreRecord(value.scores)) return false;
    if (!Number.isSafeInteger(value.round) || value.round < 1) return false;
    if (!Array.isArray(value.zoneBonuses) || !value.zoneBonuses.every(
      (bonus) => typeof bonus === "number" && Number.isSafeInteger(bonus) && bonus >= 0
    )) {
      return false;
    }
    if (!Array.isArray(value.zoneValueOffsets) || !value.zoneValueOffsets.every(
      (offset) => typeof offset === "number" && Number.isSafeInteger(offset)
    )) {
      return false;
    }
    if (!Number.isSafeInteger(value.nextPawnNumber) || value.nextPawnNumber < 1) {
      return false;
    }
    if (!Number.isSafeInteger(value.nextTokenNumber) || value.nextTokenNumber < 1) {
      return false;
    }
    return true;
  }
  function isGameEvent(value) {
    if (!isRecord(value) || typeof value.type !== "string") return false;
    switch (value.type) {
      case "turnEnded":
        return isPlayerId(value.player) && (value.reason === "manoeuvresSpent" || value.reason === "noManoeuvres");
      case "turnStarted":
      case "autoPassed":
        return isPlayerId(value.player);
      case "roundScored": {
        if (!Number.isSafeInteger(value.round) || value.round < 1) return false;
        if (!isScoreRecord(value.scoresBefore) || !isScoreRecord(value.scoresAfter)) return false;
        if (!Array.isArray(value.awards)) return false;
        return value.awards.every((award) => {
          if (!isRecord(award)) return false;
          return Number.isSafeInteger(award.zoneIndex) && award.zoneIndex >= 0 && Number.isSafeInteger(award.zoneRow) && award.zoneRow >= 0 && Number.isSafeInteger(award.zoneCol) && award.zoneCol >= 0 && (award.winner === null || isPlayerId(award.winner)) && isFiniteNumber(award.points) && award.points >= 0 && isFiniteNumber(award.topCharges) && isFiniteNumber(award.bottomCharges);
        });
      }
      case "gameOver":
        return isPlayerId(value.winner);
      case "draw":
        return true;
      default:
        return false;
    }
  }
  function isCombatant(value) {
    if (!isRecord(value)) return false;
    return isShortString(value.id) && isPlayerId(value.owner) && isFiniteNumber(value.chargesBefore) && isFiniteNumber(value.empowerBonus) && isFiniteNumber(value.power) && (value.chargesAfter === null || isFiniteNumber(value.chargesAfter)) && typeof value.destroyed === "boolean";
  }
  function isCombatReport(value) {
    if (!isRecord(value)) return false;
    return isCombatant(value.attacker) && isCombatant(value.defender) && isFiniteNumber(value.damageToAttacker) && isFiniteNumber(value.damageToDefender);
  }
  function parseMatchEffect(value) {
    if (!isRecord(value)) return null;
    switch (value.kind) {
      case "action": {
        if (!Array.isArray(value.events)) return null;
        const events = [];
        for (const event of value.events) {
          if (!isGameEvent(event)) return null;
          events.push(event);
        }
        if (value.combat !== null && !isCombatReport(value.combat)) return null;
        return { kind: "action", events, combat: value.combat };
      }
      case "undo":
        return { kind: "undo" };
      case "reset":
        return { kind: "reset" };
      case "sync":
        return { kind: "sync" };
      default:
        return null;
    }
  }
  function parseClientMessage(value) {
    if (!isRecord(value) || typeof value.t !== "string") return null;
    switch (value.t) {
      case "join": {
        if (typeof value.v !== "number" || typeof value.code !== "string") return null;
        return { t: "join", v: value.v, code: normalizeMatchCode(value.code) };
      }
      case "action": {
        const action = parseManoeuvre(value.action);
        return action ? { t: "action", action } : null;
      }
      case "undo":
        return { t: "undo" };
      case "reset":
        return { t: "reset" };
      case "leave":
        return { t: "leave" };
      case "ping":
        return { t: "ping" };
      case "sleep":
        return { t: "sleep" };
      case "wake":
        return { t: "wake" };
      default:
        return null;
    }
  }
  function parseHostMessage(value) {
    if (!isRecord(value) || typeof value.t !== "string") return null;
    switch (value.t) {
      case "welcome": {
        if (typeof value.v !== "number" || typeof value.code !== "string") return null;
        if (typeof value.canUndo !== "boolean" || !isGameState(value.state)) return null;
        const code = normalizeMatchCode(value.code);
        if (!isValidMatchCode(code)) return null;
        return { t: "welcome", v: value.v, code, state: value.state, canUndo: value.canUndo };
      }
      case "state": {
        if (typeof value.canUndo !== "boolean" || !isGameState(value.state)) return null;
        const effect = parseMatchEffect(value.effect);
        if (!effect) return null;
        return { t: "state", state: value.state, canUndo: value.canUndo, effect };
      }
      case "reject": {
        if (typeof value.error !== "string" || value.error.length === 0 || value.error.length > 300) {
          return null;
        }
        return { t: "reject", error: value.error };
      }
      case "closed": {
        if (value.reason !== "host-left") return null;
        return { t: "closed", reason: "host-left" };
      }
      case "ping":
        return { t: "ping" };
      case "sleep":
        return { t: "sleep" };
      case "wake":
        return { t: "wake" };
      default:
        return null;
    }
  }

  // src/net.ts
  var HOST_ATTEMPTS = 5;
  var JOIN_TIMEOUT_MS = 15e3;
  var HEARTBEAT_INTERVAL_MS = 3e3;
  var HEARTBEAT_TIMEOUT_MS = 2e4;
  var HEARTBEAT_GRACE_MS = 2500;
  var LinkLiveness = class {
    constructor(sendHeartbeat, onLost) {
      __publicField(this, "sendHeartbeat");
      __publicField(this, "onLost");
      __publicField(this, "timer", null);
      __publicField(this, "started", false);
      __publicField(this, "stopped", false);
      __publicField(this, "localAwake", true);
      __publicField(this, "remoteAwake", true);
      __publicField(this, "lastSeen", 0);
      __publicField(this, "graceUntil", null);
      __publicField(this, "handleVisibilityChange", () => {
        if (this.stopped) return;
        const awake = document.visibilityState !== "hidden";
        if (awake === this.localAwake) return;
        this.localAwake = awake;
        this.lastSeen = Date.now();
        this.graceUntil = null;
        if (awake) {
          this.sendHeartbeat({ t: "wake" });
          this.sendHeartbeat({ t: "ping" });
          this.startTimer();
        } else {
          this.stopTimer();
          this.sendHeartbeat({ t: "sleep" });
        }
      });
      __publicField(this, "tick", () => {
        if (this.stopped || !this.localAwake) return;
        this.sendHeartbeat({ t: "ping" });
        if (!this.remoteAwake) return;
        const now = Date.now();
        if (now - this.lastSeen <= HEARTBEAT_TIMEOUT_MS) {
          this.graceUntil = null;
          return;
        }
        if (this.graceUntil === null) {
          this.graceUntil = now + HEARTBEAT_GRACE_MS;
          return;
        }
        if (now >= this.graceUntil) {
          this.stop();
          this.onLost();
        }
      });
      this.sendHeartbeat = sendHeartbeat;
      this.onLost = onLost;
    }
    start() {
      if (this.started || this.stopped) return;
      this.started = true;
      this.localAwake = typeof document === "undefined" || document.visibilityState !== "hidden";
      this.lastSeen = Date.now();
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
      }
      if (this.localAwake) {
        this.sendHeartbeat({ t: "ping" });
        this.startTimer();
      } else {
        this.sendHeartbeat({ t: "sleep" });
      }
    }
    receive(message) {
      if (this.stopped) return;
      this.remoteAwake = message.t !== "sleep";
      this.lastSeen = Date.now();
      this.graceUntil = null;
    }
    stop() {
      if (this.stopped) return;
      this.stopped = true;
      this.stopTimer();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", this.handleVisibilityChange);
      }
    }
    startTimer() {
      if (this.timer !== null || this.stopped) return;
      this.timer = setInterval(this.tick, HEARTBEAT_INTERVAL_MS);
    }
    stopTimer() {
      if (this.timer === null) return;
      clearInterval(this.timer);
      this.timer = null;
    }
  };
  function cancelledError() {
    const error = new Error("Cancelled.");
    error.name = "AbortError";
    return error;
  }
  function isAbortError(error) {
    return error instanceof Error && error.name === "AbortError";
  }
  function describePeerFailure(prefix, error) {
    switch (error.type) {
      case "browser-incompatible":
        return "This browser can't make online matches. Try a current Chrome, Safari, Firefox or Edge.";
      case "ssl-unavailable":
        return "Online matches need an HTTPS page.";
      case "network":
      case "server-error":
      case "socket-error":
      case "socket-closed":
      case "disconnected":
        return "Couldn't reach the matchmaking service. Check your internet connection and try again.";
      default:
        return prefix;
    }
  }
  function describeHostFailure(error) {
    return describePeerFailure(
      "Couldn't create the match. Check your connection and try again.",
      error
    );
  }
  function describeJoinFailure(error) {
    if (error.type === "peer-unavailable") {
      return "Match not found. Check the code, or ask the host to create a new one.";
    }
    return describePeerFailure(
      "Couldn't connect to the host. Check the code and your connection, then try again.",
      error
    );
  }
  function createHostLink(events, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(cancelledError());
        return;
      }
      let attempts = 0;
      let activePeer = null;
      let finished = false;
      const cleanupSignal = () => {
        signal?.removeEventListener("abort", handleAbort);
      };
      function handleAbort() {
        if (finished) return;
        finished = true;
        cleanupSignal();
        try {
          activePeer?.destroy();
        } catch {
        }
        reject(cancelledError());
      }
      signal?.addEventListener("abort", handleAbort, { once: true });
      const attempt = () => {
        attempts += 1;
        const code = generateMatchCode();
        let peer;
        try {
          peer = new $dd0187d7f28e386f$export$2e2bcd8739ae039(matchPeerId(code), { debug: 0 });
        } catch {
          finished = true;
          cleanupSignal();
          reject(new Error("Couldn't start the match. Refresh the page and try again."));
          return;
        }
        activePeer = peer;
        let opened = false;
        let attemptSettled = false;
        peer.on("error", (error) => {
          if (opened || attemptSettled) return;
          attemptSettled = true;
          try {
            peer.destroy();
          } catch {
          }
          if (finished) return;
          if (error.type === "unavailable-id" && attempts < HOST_ATTEMPTS) {
            attempt();
            return;
          }
          finished = true;
          cleanupSignal();
          reject(new Error(describeHostFailure(error)));
        });
        peer.on("open", () => {
          opened = true;
          if (finished) {
            try {
              peer.destroy();
            } catch {
            }
            return;
          }
          finished = true;
          cleanupSignal();
          resolve(new HostLink(peer, code, events));
        });
      };
      attempt();
    });
  }
  var HostLink = class {
    constructor(peer, code, events) {
      __publicField(this, "code");
      __publicField(this, "peer");
      __publicField(this, "events");
      __publicField(this, "guest", null);
      __publicField(this, "liveness", null);
      __publicField(this, "closed", false);
      __publicField(this, "handlePeerError", (error) => {
        if (this.closed) return;
        console.warn("Online match signalling warning:", error.type);
      });
      __publicField(this, "handleConnection", (conn) => {
        if (this.closed) {
          try {
            conn.close();
          } catch {
          }
          return;
        }
        if (this.guest) {
          this.rejectConnection(conn, "This match already has two players.");
          return;
        }
        let joined = false;
        conn.on("data", (data) => {
          if (this.closed) return;
          const message = parseClientMessage(data);
          if (!message) {
            if (!joined) this.rejectConnection(conn, "Couldn't read that join request.");
            return;
          }
          if (!joined) {
            if (message.t !== "join") {
              this.rejectConnection(conn, "Start with a join request.");
              return;
            }
            if (message.code !== normalizeMatchCode(this.code)) {
              this.rejectConnection(conn, "That match code doesn't match this room.");
              return;
            }
            if (message.v !== PROTOCOL_VERSION) {
              this.rejectConnection(
                conn,
                "This match is running a different version of the game. Refresh both pages and try again."
              );
              return;
            }
            if (this.guest) {
              this.rejectConnection(conn, "This match already has two players.");
              return;
            }
            joined = true;
            this.guest = conn;
            this.events.onGuestJoined();
            this.startLiveness();
            return;
          }
          if (message.t === "join") return;
          if (isHeartbeatMessage(message)) {
            this.liveness?.receive(message);
            return;
          }
          if (message.t === "leave") {
            joined = false;
            if (this.guest === conn) this.guest = null;
            this.stopLiveness();
            try {
              conn.close({ flush: true });
            } catch {
            }
            this.events.onGuestLeft();
            return;
          }
          this.events.onGuestMessage(message);
        });
        conn.on("close", () => {
          if (!joined) return;
          joined = false;
          if (this.guest === conn) {
            this.guest = null;
            this.stopLiveness();
            this.events.onGuestLeft();
          }
        });
        conn.on("error", () => {
        });
      });
      this.peer = peer;
      this.code = code;
      this.events = events;
      peer.on("connection", this.handleConnection);
      peer.on("error", this.handlePeerError);
    }
    rejectConnection(conn, error) {
      const sendRejection = () => {
        try {
          conn.send({ t: "reject", error });
        } catch {
        }
        setTimeout(() => {
          try {
            conn.close({ flush: true });
          } catch {
          }
        }, 250);
      };
      if (conn.open) sendRejection();
      else conn.once("open", sendRejection);
    }
    /** Send a message to the guest, if one is connected. */
    send(message) {
      if (this.closed) return;
      const conn = this.guest;
      if (!conn || !conn.open) return;
      try {
        conn.send(message);
      } catch {
        console.warn("Could not send a message to the guest.");
      }
    }
    startLiveness() {
      if (this.liveness) return;
      this.liveness = new LinkLiveness(
        (message) => this.send(message),
        () => this.handleLivenessTimeout()
      );
      this.liveness.start();
    }
    stopLiveness() {
      this.liveness?.stop();
      this.liveness = null;
    }
    handleLivenessTimeout() {
      if (this.closed) return;
      const conn = this.guest;
      this.guest = null;
      this.stopLiveness();
      if (conn) {
        try {
          conn.close();
        } catch {
        }
      }
      this.events.onGuestLeft();
    }
    /** End the match and release the match code. */
    close() {
      if (this.closed) return;
      this.closed = true;
      this.stopLiveness();
      const conn = this.guest;
      this.guest = null;
      if (conn) {
        try {
          if (conn.open) conn.send({ t: "closed", reason: "host-left" });
          conn.close({ flush: true });
        } catch {
        }
      }
      try {
        this.peer.destroy();
      } catch {
      }
    }
  };
  function joinMatch(rawCode, events, signal) {
    return new Promise((resolve, reject) => {
      const code = normalizeMatchCode(rawCode);
      if (!isValidMatchCode(code)) {
        reject(new Error("Enter the 6-character match code from the host."));
        return;
      }
      if (signal?.aborted) {
        reject(cancelledError());
        return;
      }
      let peer;
      try {
        peer = new $dd0187d7f28e386f$export$2e2bcd8739ae039({ debug: 0 });
      } catch {
        reject(new Error("Couldn't start the connection. Refresh the page and try again."));
        return;
      }
      let conn = null;
      let settled = false;
      let timeoutId = null;
      function cleanup() {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        signal?.removeEventListener("abort", handleAbort);
      }
      function destroy() {
        cleanup();
        try {
          conn?.close();
        } catch {
        }
        try {
          peer.destroy();
        } catch {
        }
      }
      function fail2(error) {
        if (settled) return;
        settled = true;
        destroy();
        reject(typeof error === "string" ? new Error(error) : error);
      }
      function handleAbort() {
        fail2(cancelledError());
      }
      const handlePeerError = (error) => {
        if (settled) return;
        fail2(describeJoinFailure(error));
      };
      const handlePeerOpen = () => {
        if (settled) return;
        let connection;
        try {
          connection = peer.connect(matchPeerId(code), {
            reliable: true,
            serialization: "json"
          });
        } catch {
          fail2("Couldn't reach the host. Check the code and try again.");
          return;
        }
        conn = connection;
        const handleOpen = () => {
          if (settled) return;
          try {
            connection.send({ t: "join", v: PROTOCOL_VERSION, code });
          } catch {
            fail2("Couldn't reach the host. Check the code and try again.");
          }
        };
        const handleData = (data) => {
          if (settled) return;
          const message = parseHostMessage(data);
          if (!message) return;
          if (message.t === "reject") {
            fail2(message.error);
            return;
          }
          if (message.t !== "welcome") return;
          if (message.v !== PROTOCOL_VERSION) {
            fail2(
              "This match is running a different version of the game. Refresh both pages and try again."
            );
            return;
          }
          if (message.code !== code) {
            fail2("The host answered with a different match. Try again.");
            return;
          }
          settled = true;
          cleanup();
          peer.off("open", handlePeerOpen);
          peer.off("error", handlePeerError);
          connection.off("open", handleOpen);
          connection.off("data", handleData);
          connection.off("close", handleClose);
          connection.off("error", handleError);
          let link;
          try {
            link = new GuestLink(peer, code, connection, events);
          } catch {
            try {
              peer.destroy();
            } catch {
            }
            reject(new Error("Couldn't finish connecting to the host. Try again."));
            return;
          }
          resolve({ link, welcome: message });
        };
        const handleClose = () => {
          if (!settled) fail2("The connection closed before the match started. Try again.");
        };
        const handleError = () => {
          if (!settled) fail2("Couldn't connect to the host. Try again.");
        };
        connection.on("open", handleOpen);
        connection.on("data", handleData);
        connection.on("close", handleClose);
        connection.on("error", handleError);
      };
      timeoutId = setTimeout(() => {
        fail2("The host didn't respond. Check the code and try again.");
      }, JOIN_TIMEOUT_MS);
      signal?.addEventListener("abort", handleAbort, { once: true });
      peer.on("open", handlePeerOpen);
      peer.on("error", handlePeerError);
    });
  }
  var GuestLink = class {
    constructor(peer, code, conn, events) {
      __publicField(this, "code");
      __publicField(this, "peer");
      __publicField(this, "conn");
      __publicField(this, "events");
      __publicField(this, "liveness", null);
      __publicField(this, "finished", false);
      __publicField(this, "handleData", (data) => {
        if (this.finished) return;
        const message = parseHostMessage(data);
        if (!message) return;
        if (isHeartbeatMessage(message)) {
          this.liveness?.receive(message);
          return;
        }
        if (message.t === "welcome") return;
        if (message.t === "closed") {
          this.handleLost("The host left the match.");
          return;
        }
        this.events.onMessage(message);
      });
      __publicField(this, "handleConnectionClosed", () => {
        this.handleLost("Connection to the host was lost.");
      });
      __publicField(this, "handleConnectionError", () => {
        this.handleLost("Connection to the host was lost.");
      });
      __publicField(this, "handlePeerError", (error) => {
        if (this.finished) return;
        console.warn("Online match signalling warning:", error.type);
      });
      this.peer = peer;
      this.code = code;
      this.conn = conn;
      this.events = events;
      conn.on("data", this.handleData);
      conn.on("close", this.handleConnectionClosed);
      conn.on("error", this.handleConnectionError);
      peer.on("error", this.handlePeerError);
      this.liveness = new LinkLiveness(
        (message) => this.send(message),
        () => this.handleLost("Connection to the host timed out.")
      );
      this.liveness.start();
    }
    handleLost(message) {
      if (this.finished) return;
      this.finished = true;
      this.liveness?.stop();
      this.liveness = null;
      try {
        this.peer.destroy();
      } catch {
      }
      this.events.onClosed(message);
    }
    /** Send a game message to the host. */
    send(message) {
      if (this.finished) return;
      if (!this.conn.open) {
        this.handleLost("Connection to the host was lost.");
        return;
      }
      try {
        this.conn.send(message);
      } catch {
        this.handleLost("Connection to the host was lost.");
      }
    }
    /** Leave the match deliberately without firing the "host left" callback. */
    close() {
      if (this.finished) return;
      this.finished = true;
      this.liveness?.stop();
      this.liveness = null;
      try {
        if (this.conn.open) this.conn.send({ t: "leave" });
        this.conn.close({ flush: true });
      } catch {
      }
      try {
        this.peer.destroy();
      } catch {
      }
    }
  };

  // src/theme.ts
  function applyTheme(config) {
    const root = document.documentElement;
    const set = (name, value) => {
      root.style.setProperty(name, value);
    };
    set("--bg", config.theme.background);
    set("--on-color", config.theme.onColor);
    set("--surface", config.theme.surface);
    set("--surface-raised", config.theme.surfaceRaised);
    set("--border", config.theme.border);
    set("--text", config.theme.text);
    set("--text-muted", config.theme.textMuted);
    set("--text-faint", config.theme.textFaint);
    set("--cell", config.theme.cell);
    set("--cell-ink", config.theme.cellInk);
    set("--highlight", config.theme.highlight);
    set("--highlight-ink", config.theme.highlightInk);
    set("--changed", config.theme.changedCharge);
    set("--empowered", config.theme.empoweredCharge);
    set("--danger", config.theme.danger);
    set("--overlay", config.theme.overlay);
    set("--shadow", config.theme.shadow);
    set("--turn-banner-ms", `${config.ui.turnBannerMs}ms`);
    set("--computer-move-ms", `${config.ui.computerMoveHighlightMs}ms`);
    set("--kill-bonus-pop-ms", `${config.ui.killBonusPopMs}ms`);
    set("--scoring-value-change-ms", `${config.ui.scoringValueChangeMs}ms`);
    const handColumns = Math.max(
      1,
      ...PLAYER_IDS.map((player) => config.players[player].hand.length)
    );
    set("--hand-cols", String(handColumns));
    for (const player of PLAYER_IDS) {
      const palette = config.players[player];
      set(`--${player}`, palette.color);
      set(`--${player}-strong`, palette.strongColor);
      set(`--${player}-deep`, palette.deepColor);
      set(`--${player}-light`, palette.lightColor);
      set(`--${player}-action`, palette.actionColor);
      set(`--${player}-action-ink`, palette.actionInk);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = config.theme.background;
  }

  // src/main.ts
  function requireElement(selector) {
    const element = document.querySelector(selector);
    if (!element) throw new Error(`Missing required element: ${selector}`);
    return element;
  }
  var app = requireElement("#app");
  var undoBtn = requireElement("#undoBtn");
  var resetBtn = requireElement("#resetBtn");
  var turnChip = requireElement("#turnChip");
  var turnLabel = requireElement("#turnLabel");
  var topScoreChip = requireElement("#topScoreChip");
  var bottomScoreChip = requireElement("#bottomScoreChip");
  var topScoreLabel = requireElement("#topScoreLabel");
  var bottomScoreLabel = requireElement("#bottomScoreLabel");
  var topScoreValue = requireElement("#topScore");
  var bottomScoreValue = requireElement("#bottomScore");
  var roundChip = requireElement("#roundChip");
  var roundValue = requireElement("#roundValue");
  var movesChip = requireElement("#movesChip");
  var movesCount = requireElement("#movesCount");
  var movesPips = requireElement("#movesPips");
  var hintText = requireElement("#hintText");
  var cancelBtn = requireElement("#cancelBtn");
  var topHandSection = requireElement("#topHandSection");
  var topHand = requireElement("#topHand");
  var topHandLabel = requireElement("#topHandLabel");
  var bottomHandSection = requireElement("#bottomHandSection");
  var bottomHand = requireElement("#bottomHand");
  var bottomHandLabel = requireElement("#bottomHandLabel");
  var boardSlot = requireElement("#boardSlot");
  var board = requireElement("#board");
  var turnBanner = requireElement("#turnBanner");
  var turnBannerTitle = requireElement("#turnBannerTitle");
  var turnBannerSub = requireElement("#turnBannerSub");
  var toastHost = requireElement("#toastHost");
  var popoverLayer = requireElement("#popoverLayer");
  var popoverScrim = requireElement("#popoverScrim");
  var popover = requireElement("#popover");
  var popoverContent = requireElement("#popoverContent");
  var modalLayer = requireElement("#modalLayer");
  var modal = requireElement("#modal");
  var onlineBar = requireElement("#onlineBar");
  var onlineLabel = requireElement("#onlineLabel");
  var leaveMatchBtn = requireElement("#leaveMatchBtn");
  var HOST_SIDE = "bottom";
  var GUEST_SIDE = "top";
  var SOLO_HUMAN_SIDE = "bottom";
  var game = createInitialState(CONFIG);
  var mode = null;
  var history = [];
  var popoverOpen = false;
  var modalOpen = false;
  var modalDismissible = false;
  var bannerTimer;
  var toastTimer;
  var fitFrame = 0;
  var playContext = { kind: "home" };
  var waitingForHost = false;
  var onlineCanUndo = false;
  var pendingHost = null;
  var pendingAttempt = null;
  var attemptCounter = 0;
  var computerTimer;
  var computerToken = 0;
  var computerThinking = false;
  var lastComputerMove = null;
  var lastComputerMoveTimer;
  var displayScores = { top: 0, bottom: 0 };
  var displayRound = 1;
  var scoringActive = false;
  var scoringTimer;
  var scoringToken = 0;
  var zoneBonusPops = /* @__PURE__ */ new Map();
  var zoneBonusPopTimer;
  var displayZoneValues = null;
  function make(tag, className = "", text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  function pluralize(count, singular, plural = `${singular}s`) {
    return count === 1 ? singular : plural;
  }
  function articleFor(word) {
    return /^[aeiou]/i.test(word) ? "an" : "a";
  }
  function playerLabel(player) {
    return CONFIG.players[player].label;
  }
  function isHost() {
    return playContext.kind === "online" && playContext.role === "host";
  }
  function isGuest() {
    return playContext.kind === "online" && playContext.role === "guest";
  }
  function hasUndoAvailable() {
    return isGuest() ? onlineCanUndo : history.length > 0;
  }
  function guestIsWaiting() {
    return isGuest() && waitingForHost;
  }
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }
  function lineName(axis, lineNumber) {
    return `${axis === "row" ? "row" : "column"} ${lineNumber}`;
  }
  function zoneName(zone) {
    switch (zone) {
      case "up":
        return "Top action row";
      case "left":
        return "Top action column";
      case "bottom":
        return "Bottom action row";
      case "right":
        return "Bottom action column";
    }
  }
  function tokenCoord(token) {
    if (token.location !== "board" || token.row === null || token.col === null) return null;
    return { row: token.row, col: token.col };
  }
  function tokenLineNumber(pawn, axis) {
    return axis === "row" ? pawn.row : pawn.col;
  }
  function tokenZoneOrder(token) {
    const zone = getTokenZone(token, CONFIG);
    if (!zone) return 2;
    return getZoneKind(zone) === "row" ? 0 : 1;
  }
  function emptyModeView(hint) {
    return {
      targetCells: /* @__PURE__ */ new Set(),
      targetPawnIds: /* @__PURE__ */ new Set(),
      targetTokenIds: /* @__PURE__ */ new Set(),
      sourceCellKey: null,
      handTokenId: null,
      hint
    };
  }
  function buildModeView(activeMode) {
    if (activeMode.kind === "pawnStep") {
      const pawn2 = findPawn(game, activeMode.pawnId);
      if (!pawn2) return emptyModeView("Choose a highlighted cell.");
      return {
        targetCells: new Set(getRegularMoveTargets(game, pawn2.id, CONFIG).map(coordKey)),
        targetPawnIds: /* @__PURE__ */ new Set(),
        targetTokenIds: /* @__PURE__ */ new Set(),
        sourceCellKey: coordKey(pawn2),
        handTokenId: null,
        hint: "Move: choose a highlighted cell along a row, column or diagonal."
      };
    }
    if (activeMode.kind === "tokenPlace") {
      const token = findToken(game, activeMode.tokenId);
      const tokenName = token ? CONFIG.tokens[token.type].name : "token";
      return {
        targetCells: new Set(getPlacementCells(game, activeMode.tokenId, CONFIG).map(coordKey)),
        targetPawnIds: /* @__PURE__ */ new Set(),
        targetTokenIds: /* @__PURE__ */ new Set(),
        sourceCellKey: null,
        handTokenId: activeMode.tokenId,
        hint: `Place ${tokenName}: tap a highlighted action cell.`
      };
    }
    if (activeMode.kind === "tokenStep") {
      const token = findToken(game, activeMode.tokenId);
      if (!token) return emptyModeView("Choose a highlighted action cell.");
      const name = CONFIG.tokens[token.type].name;
      const coords = tokenCoord(token);
      return {
        targetCells: new Set(getTokenStepTargets(game, token.id, CONFIG).map(coordKey)),
        targetPawnIds: /* @__PURE__ */ new Set(),
        targetTokenIds: /* @__PURE__ */ new Set(),
        sourceCellKey: coords ? coordKey(coords) : null,
        handTokenId: null,
        hint: `Move ${name}: tap a highlighted action cell.`
      };
    }
    if (activeMode.kind === "tokenSwap") {
      const token = findToken(game, activeMode.tokenId);
      if (!token) return emptyModeView("Choose another of your tokens.");
      const name = CONFIG.tokens[token.type].name;
      const coords = tokenCoord(token);
      const targetTokenIds = new Set(getSwapTargets(game, token.id));
      const targetCells = /* @__PURE__ */ new Set();
      for (const id of targetTokenIds) {
        const partner = findToken(game, id);
        const partnerCoords = partner ? tokenCoord(partner) : null;
        if (partnerCoords) targetCells.add(coordKey(partnerCoords));
      }
      return {
        targetCells,
        targetPawnIds: /* @__PURE__ */ new Set(),
        targetTokenIds,
        sourceCellKey: coords ? coordKey(coords) : null,
        handTokenId: null,
        hint: `Invert ${name}: tap another of your tokens.`
      };
    }
    const pawn = findPawn(game, activeMode.pawnId);
    if (!pawn) return emptyModeView("Choose a highlighted target.");
    const preview = getActivationTargets(game, pawn.id, activeMode.tokenId, CONFIG);
    if (!preview) return emptyModeView("Choose a highlighted target.");
    if (activeMode.kind === "tokenAttack") {
      const targetPawnIds = new Set(preview.targetPawnIds);
      const targetCells = /* @__PURE__ */ new Set();
      for (const id of targetPawnIds) {
        const target = findPawn(game, id);
        if (target) targetCells.add(coordKey(target));
      }
      return {
        targetCells,
        targetPawnIds,
        targetTokenIds: /* @__PURE__ */ new Set(),
        sourceCellKey: coordKey(pawn),
        handTokenId: null,
        hint: "Attack: tap a highlighted enemy pawn."
      };
    }
    const line = preview.axis ? lineName(preview.axis, tokenLineNumber(pawn, preview.axis)) : "the token's line";
    return {
      targetCells: new Set(preview.cells.map(coordKey)),
      targetPawnIds: /* @__PURE__ */ new Set(),
      targetTokenIds: /* @__PURE__ */ new Set(),
      sourceCellKey: coordKey(pawn),
      handTokenId: null,
      hint: `Split: choose a highlighted adjacent cell in ${line}.`
    };
  }
  function cellAriaLabel(coord, kind, zone, pawn, token) {
    let position;
    if (kind === "board") {
      position = `Board cell, row ${coord.row}, column ${coord.col}`;
    } else if (zone) {
      const slot = zone === "up" || zone === "bottom" ? coord.col + 1 : coord.row + 1;
      position = `${zoneName(zone)}, slot ${slot}`;
    } else {
      position = "Action cell";
    }
    if (pawn) {
      const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
      const empowerNote = empowerBonus > 0 ? ` Empowered: +${empowerBonus} power in combat.` : "";
      return `${position}: ${playerLabel(pawn.owner)} pawn with ${pawn.charges} ${pluralize(pawn.charges, "charge")}.${empowerNote}`;
    }
    if (token) {
      const definition = CONFIG.tokens[token.type];
      const face = token.consumed ? "consumed" : definition.passive ? "passive" : "active";
      return `${position}: ${playerLabel(token.owner)} ${definition.name} token, ${face}.`;
    }
    return `${position}, empty.`;
  }
  function makePawnElement(pawn) {
    const pawnEl = make("span", `pawn player-${pawn.owner}`);
    pawnEl.dataset.pieceId = pawn.id;
    if (game.changedPawnIds.includes(pawn.id)) pawnEl.classList.add("is-changed");
    const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
    if (empowerBonus > 0) pawnEl.classList.add("is-empowered");
    if (pawn.charges >= 10) pawnEl.classList.add("has-wide-number");
    pawnEl.setAttribute("aria-hidden", "true");
    pawnEl.appendChild(make("span", "pawn-charge", String(pawn.charges)));
    return pawnEl;
  }
  function makeTokenElement(token) {
    const definition = CONFIG.tokens[token.type];
    const tokenEl = make("span", `action-token player-${token.owner}`);
    tokenEl.dataset.pieceId = token.id;
    if (token.consumed) tokenEl.classList.add("is-consumed");
    else if (definition.passive) tokenEl.classList.add("is-passive");
    tokenEl.setAttribute("aria-hidden", "true");
    tokenEl.innerHTML = TOKEN_ICONS[token.type];
    return tokenEl;
  }
  function makeZoneOverlay(zoneIndex) {
    const coords = getZoneCoords(zoneIndex, CONFIG);
    const overlay = make("div", "zone-overlay");
    overlay.dataset.zoneIndex = String(zoneIndex);
    overlay.setAttribute("aria-hidden", "true");
    if (!coords) return overlay;
    const zoneSize = Math.max(1, Math.floor(CONFIG.zones.size));
    overlay.style.gridRow = `${coords.row * zoneSize + 2} / span ${zoneSize}`;
    overlay.style.gridColumn = `${coords.col * zoneSize + 2} / span ${zoneSize}`;
    const controller = getZoneController(game, zoneIndex, CONFIG);
    overlay.dataset.controller = controller ?? "none";
    const value = Math.max(
      0,
      Math.round(displayZoneValues?.[zoneIndex] ?? getZoneValue(game, zoneIndex, CONFIG))
    );
    const previousValue = zoneBonusPops.get(zoneIndex);
    if (previousValue !== void 0) overlay.classList.add("has-new-circles");
    const circle = make("span", "zone-circle");
    circle.dataset.points = String(value);
    if (value >= 10) circle.classList.add("has-wide-label");
    if (previousValue !== void 0) circle.classList.add("is-pop");
    circle.appendChild(make("span", "zone-circle-label", String(value)));
    overlay.appendChild(circle);
    return overlay;
  }
  function renderBoard(view) {
    const size = CONFIG.boardSize;
    const highlight = lastComputerMove;
    const fragment = document.createDocumentFragment();
    for (let gridRow = 0; gridRow < size + 2; gridRow += 1) {
      for (let gridCol = 0; gridCol < size + 2; gridCol += 1) {
        const onTopOrBottomEdge = gridRow === 0 || gridRow === size + 1;
        const onLeftOrRightEdge = gridCol === 0 || gridCol === size + 1;
        if (onTopOrBottomEdge && onLeftOrRightEdge) {
          const corner = make("div", "corner-cell");
          corner.setAttribute("aria-hidden", "true");
          corner.style.gridRow = String(gridRow + 1);
          corner.style.gridColumn = String(gridCol + 1);
          fragment.appendChild(corner);
          continue;
        }
        let kind;
        let coord;
        let zone = null;
        if (gridRow === 0) {
          kind = "action";
          coord = { row: -1, col: gridCol - 1 };
          zone = "up";
        } else if (gridRow === size + 1) {
          kind = "action";
          coord = { row: size, col: gridCol - 1 };
          zone = "bottom";
        } else if (gridCol === 0) {
          kind = "action";
          coord = { row: gridRow - 1, col: -1 };
          zone = "left";
        } else if (gridCol === size + 1) {
          kind = "action";
          coord = { row: gridRow - 1, col: size };
          zone = "right";
        } else {
          kind = "board";
          coord = { row: gridRow - 1, col: gridCol - 1 };
        }
        const key = coordKey(coord);
        const cell = make("button", "cell");
        cell.type = "button";
        cell.style.gridRow = String(gridRow + 1);
        cell.style.gridColumn = String(gridCol + 1);
        cell.dataset.cellKey = key;
        cell.dataset.row = String(coord.row);
        cell.dataset.col = String(coord.col);
        cell.dataset.kind = kind;
        if (kind === "action") {
          zone = zone ?? getActionZone(coord.row, coord.col, size);
          if (zone) {
            const owner = getZoneOwner(zone);
            cell.classList.add("action-cell", `player-${owner}`);
            cell.dataset.zone = zone;
            cell.dataset.owner = owner;
          }
        } else {
          cell.classList.add("board-cell");
          const boardZone = getBoardZone(coord.row, coord.col, CONFIG);
          if (boardZone) {
            cell.dataset.zoneShade = (boardZone.row + boardZone.col) % 2 === 0 ? "light" : "dark";
          }
        }
        const pawn = kind === "board" ? getPawnAt(game, coord.row, coord.col) : void 0;
        const placedToken = kind === "action" ? getTokenAt(game, coord.row, coord.col) : void 0;
        if (pawn) cell.classList.add("has-piece");
        if (placedToken) cell.classList.add("has-piece");
        if (!pawn && !placedToken) cell.classList.add("is-empty");
        if (view) {
          if (view.targetCells.has(key)) cell.classList.add("is-target");
          if (view.sourceCellKey === key) cell.classList.add("is-source");
        }
        const isFocusable = view ? view.targetCells.has(key) || view.sourceCellKey === key : Boolean(pawn || placedToken);
        cell.tabIndex = isFocusable ? 0 : -1;
        cell.setAttribute("aria-label", cellAriaLabel(coord, kind, zone, pawn, placedToken));
        if (pawn) cell.appendChild(makePawnElement(pawn));
        if (placedToken) cell.appendChild(makeTokenElement(placedToken));
        if (highlight?.fromCells.has(key)) {
          const mark = make("span", "last-move-mark is-from");
          mark.setAttribute("aria-hidden", "true");
          cell.appendChild(mark);
        }
        if (highlight?.toCells.has(key)) {
          const mark = make("span", "last-move-mark is-to");
          mark.setAttribute("aria-hidden", "true");
          cell.appendChild(mark);
        }
        fragment.appendChild(cell);
      }
    }
    const zoneCount = getZoneCount(CONFIG);
    for (let zoneIndex = 0; zoneIndex < zoneCount; zoneIndex += 1) {
      fragment.appendChild(makeZoneOverlay(zoneIndex));
    }
    board.replaceChildren(fragment);
  }
  function idleHintText() {
    if (guestIsWaiting()) return "Waiting for the host\u2026";
    if (playContext.kind === "online" && playContext.side !== game.currentPlayer) {
      return `Waiting for ${playerLabel(game.currentPlayer)}\u2026`;
    }
    if (playContext.kind === "solo" && (computerThinking || playContext.computerSide === game.currentPlayer)) {
      return "Computer is thinking\u2026";
    }
    if (playContext.kind === "online" || playContext.kind === "solo") {
      return "Your turn \u2014 tap a pawn, token, or hand token.";
    }
    return "Tap a pawn, token, or hand token.";
  }
  function syncScoreDisplayFromGame() {
    displayScores = { top: game.scores.top, bottom: game.scores.bottom };
    displayRound = game.round;
  }
  function renderScoreboard() {
    topScoreValue.textContent = String(displayScores.top);
    bottomScoreValue.textContent = String(displayScores.bottom);
    roundValue.textContent = String(displayRound);
    const target = CONFIG.zones.winScore;
    topScoreChip.setAttribute(
      "aria-label",
      `${playerLabel("top")} score: ${displayScores.top} of ${target}`
    );
    bottomScoreChip.setAttribute(
      "aria-label",
      `${playerLabel("bottom")} score: ${displayScores.bottom} of ${target}`
    );
    roundChip.setAttribute("aria-label", `Round ${displayRound}`);
  }
  function bumpScoreChip(player) {
    const chip = player === "top" ? topScoreChip : bottomScoreChip;
    chip.classList.remove("is-bumped");
    void chip.offsetWidth;
    chip.classList.add("is-bumped");
  }
  function setScoringLock(locked) {
    scoringActive = locked;
    app.classList.toggle("is-scoring", locked);
  }
  function clearScoringTimer() {
    if (scoringTimer !== void 0) {
      window.clearTimeout(scoringTimer);
      scoringTimer = void 0;
    }
  }
  function clearScoringMarks() {
    board.querySelectorAll(".zone-overlay.is-scoring").forEach((element) => element.classList.remove("is-scoring"));
    board.querySelectorAll(".zone-circle").forEach((circle) => {
      circle.classList.remove("is-lit", "is-changing", "is-gain", "is-loss");
      delete circle.dataset.powerChange;
    });
  }
  function stopScoringSequence() {
    scoringToken += 1;
    clearScoringTimer();
    setScoringLock(false);
    clearScoringMarks();
  }
  function clearZoneBonusPopTimer() {
    if (zoneBonusPopTimer !== void 0) {
      window.clearTimeout(zoneBonusPopTimer);
      zoneBonusPopTimer = void 0;
    }
  }
  function clearZoneBonusPopClasses() {
    board.querySelectorAll(".zone-circle.is-pop").forEach((element) => element.classList.remove("is-pop"));
    board.querySelectorAll(".zone-overlay.has-new-circles").forEach((element) => element.classList.remove("has-new-circles"));
  }
  function setZoneCircleValue(circle, value) {
    const rounded = Math.max(0, Math.round(value));
    circle.dataset.points = String(rounded);
    circle.classList.toggle("has-wide-label", rounded >= 10);
    const label = circle.querySelector(".zone-circle-label");
    if (label) label.textContent = String(rounded);
  }
  function roundZoneDeltas(before, after) {
    const count = getZoneCount(CONFIG);
    return Array.from(
      { length: count },
      (_, zoneIndex) => (after.zoneValueOffsets[zoneIndex] ?? 0) - (before.zoneValueOffsets[zoneIndex] ?? 0)
    );
  }
  function roundChangesZoneValues(before, after) {
    return roundZoneDeltas(before, after).some((delta) => delta !== 0);
  }
  function buildZonePowerChanges(event, before, after) {
    const awards = new Map(event.awards.map((award) => [award.zoneIndex, award]));
    const deltas = roundZoneDeltas(before, after);
    const changes = [];
    for (let zoneIndex = 0; zoneIndex < deltas.length; zoneIndex += 1) {
      const delta = deltas[zoneIndex] ?? 0;
      if (delta === 0) continue;
      const toValue = Math.max(0, Math.round(getZoneValue(after, zoneIndex, CONFIG)));
      changes.push({
        zoneIndex,
        delta,
        // Include any kill bonus earned by the action that ended the round; the
        // round adjustment itself is applied on top of that value.
        fromValue: Math.max(0, toValue - delta),
        toValue,
        award: awards.get(zoneIndex) ?? null
      });
    }
    return changes;
  }
  function updateZoneBonusPops(before, after) {
    clearZoneBonusPopTimer();
    clearZoneBonusPopClasses();
    zoneBonusPops = /* @__PURE__ */ new Map();
    const count = getZoneCount(CONFIG);
    for (let zoneIndex = 0; zoneIndex < count; zoneIndex += 1) {
      if ((after.zoneBonuses[zoneIndex] ?? 0) > (before.zoneBonuses[zoneIndex] ?? 0)) {
        zoneBonusPops.set(
          zoneIndex,
          Math.max(0, Math.round(getZoneValue(before, zoneIndex, CONFIG)))
        );
      }
    }
    if (zoneBonusPops.size > 0) {
      zoneBonusPopTimer = window.setTimeout(() => {
        zoneBonusPopTimer = void 0;
        zoneBonusPops = /* @__PURE__ */ new Map();
        clearZoneBonusPopClasses();
      }, CONFIG.ui.killBonusPopMs);
    }
  }
  function cancelScoringAnimation() {
    stopScoringSequence();
    clearZoneBonusPopTimer();
    zoneBonusPops = /* @__PURE__ */ new Map();
    clearZoneBonusPopClasses();
    displayZoneValues = null;
    syncScoreDisplayFromGame();
  }
  function startScoringAnimation(event, before, after, onDone) {
    stopScoringSequence();
    const token = ++scoringToken;
    const changes = buildZonePowerChanges(event, before, after);
    const finalScores = { top: after.scores.top, bottom: after.scores.bottom };
    const finalRound = after.winner === null ? after.round : event.round;
    displayZoneValues = Array.from(
      { length: getZoneCount(CONFIG) },
      (_, zoneIndex) => Math.max(0, Math.round(getZoneValue(after, zoneIndex, CONFIG)))
    );
    for (const change of changes) displayZoneValues[change.zoneIndex] = change.fromValue;
    setScoringLock(true);
    const finish = () => {
      if (token !== scoringToken) return;
      scoringTimer = void 0;
      clearScoringMarks();
      setScoringLock(false);
      displayScores = finalScores;
      displayRound = finalRound;
      displayZoneValues = null;
      render();
      onDone();
    };
    function scheduleZone(index) {
      if (token !== scoringToken) return;
      if (index >= changes.length) {
        scoringTimer = window.setTimeout(finish, CONFIG.ui.scoringFinishDelayMs);
        return;
      }
      const delay = index === 0 ? CONFIG.ui.scoringStartDelayMs : CONFIG.ui.scoringZoneDelayMs;
      scoringTimer = window.setTimeout(() => beginZone(index), delay);
    }
    function animatePowerChange(change, overlay, circle, index) {
      if (token !== scoringToken) return;
      const duration = Math.max(0, CONFIG.ui.scoringValueChangeMs);
      const swapDelay = Math.round(duration * 0.36);
      if (circle) {
        circle.classList.remove("is-lit", "is-changing", "is-gain", "is-loss");
        void circle.offsetWidth;
        circle.classList.add("is-changing", change.delta > 0 ? "is-gain" : "is-loss");
        circle.dataset.powerChange = change.delta > 0 ? "gain" : "loss";
      }
      scoringTimer = window.setTimeout(() => {
        if (token !== scoringToken) return;
        displayZoneValues[change.zoneIndex] = change.toValue;
        if (circle) setZoneCircleValue(circle, change.toValue);
        scoringTimer = window.setTimeout(() => {
          if (token !== scoringToken) return;
          circle?.classList.remove("is-changing", "is-gain", "is-loss");
          if (circle) delete circle.dataset.powerChange;
          overlay?.classList.remove("is-scoring");
          scheduleZone(index + 1);
        }, Math.max(0, duration - swapDelay));
      }, swapDelay);
    }
    function beginZone(index) {
      if (token !== scoringToken) return;
      const change = changes[index];
      if (!change) {
        scheduleZone(index + 1);
        return;
      }
      const overlay = board.querySelector(
        `.zone-overlay[data-zone-index="${change.zoneIndex}"]`
      );
      const circle = overlay?.querySelector(".zone-circle") ?? null;
      circle?.classList.remove("is-pop");
      overlay?.classList.remove("has-new-circles");
      overlay?.classList.add("is-scoring");
      const award = change.award;
      if (!award || award.winner === null || award.points <= 0) {
        animatePowerChange(change, overlay, circle, index);
        return;
      }
      const points = Math.max(0, Math.round(award.points));
      const zoneWinner = award.winner;
      const zoneChange = change;
      let lit = 0;
      function lightNext() {
        if (token !== scoringToken) return;
        if (lit >= points) {
          scoringTimer = window.setTimeout(() => {
            if (token !== scoringToken) return;
            circle?.classList.remove("is-lit");
            animatePowerChange(zoneChange, overlay, circle, index);
          }, CONFIG.ui.scoringZoneHoldMs);
          return;
        }
        if (circle) {
          circle.classList.remove("is-lit");
          void circle.offsetWidth;
          circle.classList.add("is-lit");
        }
        displayScores[zoneWinner] += 1;
        renderScoreboard();
        bumpScoreChip(zoneWinner);
        lit += 1;
        scoringTimer = window.setTimeout(lightNext, CONFIG.ui.scoringCircleDelayMs);
      }
      lightNext();
    }
    scheduleZone(0);
  }
  function renderHud(view) {
    const current = game.currentPlayer;
    turnChip.classList.remove("player-top", "player-bottom");
    turnChip.classList.add(`player-${current}`);
    turnLabel.textContent = `${playerLabel(current)}'s turn`;
    movesChip.setAttribute(
      "aria-label",
      `Manoeuvres remaining: ${game.manoeuvresLeft} of ${CONFIG.rules.manoeuvresPerTurn}`
    );
    movesChip.classList.toggle("is-spent", game.manoeuvresLeft <= 0);
    const movesWord = movesChip.querySelector(".moves-word");
    if (movesWord) {
      movesWord.textContent = CONFIG.rules.manoeuvresPerTurn === 1 ? "Manoeuvre" : "Manoeuvres";
    }
    movesCount.textContent = String(game.manoeuvresLeft);
    const pips = document.createDocumentFragment();
    for (let index = 0; index < CONFIG.rules.manoeuvresPerTurn; index += 1) {
      const pip = make("span", "move-pip");
      if (index < game.manoeuvresLeft) pip.classList.add("is-filled");
      pips.appendChild(pip);
    }
    movesPips.replaceChildren(pips);
    renderScoreboard();
    if (scoringActive) {
      hintText.textContent = "Scoring the round\u2026";
      hintText.classList.remove("is-instruction");
      cancelBtn.hidden = true;
    } else if (game.winner !== null) {
      hintText.textContent = "Game over.";
      hintText.classList.remove("is-instruction");
      cancelBtn.hidden = true;
    } else if (view) {
      hintText.textContent = view.hint;
      hintText.classList.add("is-instruction");
      cancelBtn.hidden = false;
    } else {
      hintText.textContent = idleHintText();
      hintText.classList.remove("is-instruction");
      cancelBtn.hidden = true;
    }
    undoBtn.disabled = scoringActive || !hasUndoAvailable() || guestIsWaiting();
    resetBtn.disabled = scoringActive || guestIsWaiting();
  }
  function renderHand(player) {
    const section = player === "top" ? topHandSection : bottomHandSection;
    const list = player === "top" ? topHand : bottomHand;
    const isActivePlayer = game.winner === null && !scoringActive && game.currentPlayer === player;
    let canPick = isActivePlayer;
    if (playContext.kind === "online") {
      canPick = canPick && playContext.side === player && !guestIsWaiting();
    } else if (playContext.kind === "solo") {
      canPick = canPick && playContext.humanSide === player && !computerThinking;
    }
    section.classList.toggle("is-active", isActivePlayer);
    const handTokens = game.tokens.filter(
      (token) => token.owner === player && token.location === "hand"
    );
    const fragment = document.createDocumentFragment();
    if (handTokens.length === 0) {
      fragment.appendChild(make("p", "hand-empty", "No tokens in hand"));
    } else {
      for (const token of handTokens) {
        const definition = CONFIG.tokens[token.type];
        const selected = mode?.kind === "tokenPlace" && mode.tokenId === token.id;
        const button = make("button", `hand-token player-${player}`);
        button.type = "button";
        button.dataset.tokenId = token.id;
        button.disabled = !canPick;
        button.setAttribute("aria-pressed", String(selected));
        button.setAttribute(
          "aria-label",
          `${definition.name} token in ${playerLabel(player)} hand`
        );
        button.title = definition.description;
        if (selected) button.classList.add("is-selected");
        const icon = make("span", "hand-token-icon");
        icon.innerHTML = TOKEN_ICONS[token.type];
        icon.setAttribute("aria-hidden", "true");
        button.append(icon, make("span", "hand-token-label", definition.name));
        fragment.appendChild(button);
      }
    }
    list.replaceChildren(fragment);
  }
  function render() {
    const view = mode ? buildModeView(mode) : null;
    renderHud(view);
    renderHand("top");
    renderHand("bottom");
    renderBoard(view);
    renderSessionBar();
    scheduleFit();
  }
  function showTurnBanner(player) {
    window.clearTimeout(bannerTimer);
    turnBanner.classList.remove("player-top", "player-bottom", "is-visible");
    turnBanner.classList.add(`player-${player}`);
    void turnBanner.offsetWidth;
    turnBannerTitle.textContent = `${playerLabel(player)}'s turn`;
    const bannerParts = [
      `${CONFIG.rules.manoeuvresPerTurn} ${pluralize(
        CONFIG.rules.manoeuvresPerTurn,
        "manoeuvre"
      )}`
    ];
    if (playContext.kind === "online") {
      bannerParts.push(player === playContext.side ? "Your move" : "Opponent's move");
    } else if (playContext.kind === "solo") {
      bannerParts.push(player === playContext.humanSide ? "Your move" : "Computer's move");
    }
    turnBannerSub.textContent = bannerParts.join(" \xB7 ");
    turnBanner.setAttribute("aria-hidden", "false");
    turnBanner.classList.add("is-visible");
    bannerTimer = window.setTimeout(() => {
      turnBanner.classList.remove("is-visible");
      turnBanner.setAttribute("aria-hidden", "true");
    }, CONFIG.ui.turnBannerMs);
  }
  function hideTurnBanner() {
    window.clearTimeout(bannerTimer);
    bannerTimer = void 0;
    turnBanner.classList.remove("is-visible");
    turnBanner.setAttribute("aria-hidden", "true");
  }
  function showToast(content, options = {}) {
    window.clearTimeout(toastTimer);
    const kind = options.kind ?? "info";
    const toast = make("div", `toast toast-${kind}`);
    if (typeof content === "string") toast.textContent = content;
    else toast.appendChild(content);
    toastHost.replaceChildren(toast);
    const fallback = kind === "combat" ? CONFIG.ui.combatToastMs : CONFIG.ui.toastMs;
    toastTimer = window.setTimeout(() => {
      toastHost.replaceChildren();
    }, options.durationMs ?? fallback);
  }
  function clearToast() {
    window.clearTimeout(toastTimer);
    toastTimer = void 0;
    toastHost.replaceChildren();
  }
  function buildCombatRow(role, report) {
    const row = make("div", `combat-row player-${report.owner}`);
    const swatch = make("span", "combat-swatch");
    swatch.setAttribute("aria-hidden", "true");
    const roleName = make(
      "span",
      "combat-role",
      `${playerLabel(report.owner)} ${role}`
    );
    const math = make("span", "combat-math");
    math.appendChild(make("strong", "combat-raw", String(report.chargesBefore)));
    if (report.empowerBonus > 0) {
      math.appendChild(make("span", "combat-bonus", `+ ${report.empowerBonus} empower`));
    }
    math.appendChild(make("span", "combat-total", String(report.power)));
    row.append(swatch, roleName, math);
    return row;
  }
  function buildCombatToast(report) {
    const wrapper = make("div", "combat-toast");
    const kicker = make("div", "toast-kicker");
    const kickerIcon = make("span", "toast-kicker-icon");
    kickerIcon.innerHTML = TOKEN_ICONS.attack;
    kickerIcon.setAttribute("aria-hidden", "true");
    kicker.append(kickerIcon, make("span", "", "Combat result"));
    wrapper.appendChild(kicker);
    const rows = make("div", "combat-rows");
    rows.append(
      buildCombatRow("attacker", report.attacker),
      buildCombatRow("defender", report.defender)
    );
    wrapper.appendChild(rows);
    const result = make("div", "combat-result");
    const describeSide = (role, side, damage) => {
      const label = `${playerLabel(side.owner)} ${role}`;
      if (damage <= 0) return `${label} takes no damage`;
      if (side.destroyed) return `${label} takes ${damage} damage and is destroyed`;
      return `${label} takes ${damage} damage \u2192 ${side.chargesAfter} left`;
    };
    result.textContent = `${describeSide("attacker", report.attacker, report.damageToAttacker)} \xB7 ${describeSide(
      "defender",
      report.defender,
      report.damageToDefender
    )}`;
    wrapper.appendChild(result);
    return wrapper;
  }
  function showCombatToast(report) {
    showToast(buildCombatToast(report), { kind: "combat", durationMs: CONFIG.ui.combatToastMs });
  }
  function syncInert() {
    app.inert = popoverOpen || modalOpen;
  }
  function closePopover() {
    if (!popoverOpen) return;
    popoverOpen = false;
    popoverLayer.hidden = true;
    popoverContent.replaceChildren();
    syncInert();
  }
  function openPopover(anchor, label, content) {
    if (modalOpen) return;
    closePopover();
    popoverContent.replaceChildren(content);
    popover.setAttribute("aria-label", label);
    popoverLayer.hidden = false;
    const menuWidth = popover.offsetWidth;
    const menuHeight = popover.offsetHeight;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const margin = 8;
    const gap = 10;
    const anchorCenterX = anchor.left + anchor.width / 2;
    const left = clamp(
      anchorCenterX - menuWidth / 2,
      margin,
      Math.max(margin, viewportWidth - margin - menuWidth)
    );
    let top = anchor.top - menuHeight - gap;
    let placement = "above";
    if (top < margin) {
      top = anchor.bottom + gap;
      placement = "below";
    }
    if (top + menuHeight > viewportHeight - margin) {
      top = Math.max(margin, viewportHeight - margin - menuHeight);
    }
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
    popover.dataset.placement = placement;
    popover.style.setProperty(
      "--arrow-x",
      `${Math.round(clamp(anchorCenterX - left, 18, Math.max(18, menuWidth - 18)))}px`
    );
    popoverOpen = true;
    syncInert();
    popover.focus({ preventScroll: true });
  }
  function buildPopoverContent(content) {
    const wrapper = make("div", "menu");
    const header = make("div", "popover-head");
    const dot = make("span", `popover-dot player-${content.owner}`);
    dot.setAttribute("aria-hidden", "true");
    const title = make("span", "popover-title", content.title);
    const meta = make(
      "span",
      `popover-meta${content.metaTone ? ` is-${content.metaTone}` : ""}`,
      content.meta
    );
    header.append(dot, title, meta);
    wrapper.appendChild(header);
    if (content.note) {
      const note = make("div", "popover-note");
      const noteIcon = make("span", "popover-note-icon");
      noteIcon.innerHTML = TOKEN_ICONS.empower;
      noteIcon.setAttribute("aria-hidden", "true");
      note.append(noteIcon, make("span", "", content.note));
      wrapper.appendChild(note);
    }
    const list = make("div", "menu-list");
    for (const item of content.items) {
      const button = make("button", "menu-item");
      button.type = "button";
      button.disabled = Boolean(item.disabled);
      const icon = make("span", `menu-icon player-${item.owner}`);
      icon.innerHTML = item.icon;
      icon.setAttribute("aria-hidden", "true");
      const text = make("span", "menu-text");
      text.append(
        make("span", "menu-label", item.label),
        make("span", "menu-detail", item.detail)
      );
      button.append(icon, text);
      button.addEventListener("click", () => {
        if (button.disabled) return;
        hideTurnBanner();
        closePopover();
        item.onSelect();
      });
      list.appendChild(button);
    }
    wrapper.appendChild(list);
    return wrapper;
  }
  function anchorRect(cell, selector) {
    const piece = cell.querySelector(selector);
    return (piece ?? cell).getBoundingClientRect();
  }
  function openPawnMenu(pawn, anchor) {
    const items = [];
    const alignedTokens = getAlignedTokensForPawn(game, pawn.id, CONFIG).filter((token) => token.type !== "empower" && !token.consumed).sort((a, b) => tokenZoneOrder(a) - tokenZoneOrder(b));
    for (const token of alignedTokens) {
      const definition = CONFIG.tokens[token.type];
      const preview = getActivationTargets(game, pawn.id, token.id, CONFIG);
      if (!preview) continue;
      let detail;
      let disabled = false;
      if (preview.effect === "charge") {
        const gain = getChargeGain(pawn, CONFIG);
        if (gain <= 0) {
          disabled = true;
          detail = `Already at max (${CONFIG.rules.maxPawnCharges} charges)`;
        } else if (gain < CONFIG.rules.chargeTokenGain) {
          detail = `Gain +${gain} ${pluralize(gain, "charge")} \xB7 max ${CONFIG.rules.maxPawnCharges}`;
        } else {
          detail = `Gain +${gain} ${pluralize(gain, "charge")}`;
        }
      } else if (preview.effect === "attack") {
        if (preview.targetPawnIds.length === 0) {
          disabled = true;
          detail = "No adjacent enemy";
        } else {
          detail = "Attack an adjacent enemy";
        }
      } else {
        const line = preview.axis ? lineName(preview.axis, tokenLineNumber(pawn, preview.axis)) : "the token's line";
        if (pawn.charges < CONFIG.rules.splitMinCharges) {
          disabled = true;
          detail = `Needs ${CONFIG.rules.splitMinCharges}+ charges`;
        } else if (preview.cells.length === 0) {
          disabled = true;
          detail = `No free adjacent cell in ${line}`;
        } else {
          detail = `Split along ${line}`;
        }
      }
      items.push({
        icon: TOKEN_ICONS[token.type],
        label: definition.name,
        detail,
        owner: token.owner,
        disabled,
        onSelect: () => {
          if (preview.effect === "charge") {
            performAction({ kind: "tokenActivate", pawnId: pawn.id, tokenId: token.id });
          } else if (preview.effect === "split") {
            mode = { kind: "tokenSplit", pawnId: pawn.id, tokenId: token.id };
            render();
          } else {
            mode = { kind: "tokenAttack", pawnId: pawn.id, tokenId: token.id };
            render();
          }
        }
      });
    }
    const stepTargets = getRegularMoveTargets(game, pawn.id, CONFIG);
    const stepDisabled = stepTargets.length === 0;
    const stepDetail = stepDisabled ? "No legal pawn move" : "Any free cell in 8 directions \xB7 no charge cost";
    items.push({
      icon: ICONS.step,
      label: "Move pawn",
      detail: stepDetail,
      owner: pawn.owner,
      disabled: stepDisabled,
      onSelect: () => {
        mode = { kind: "pawnStep", pawnId: pawn.id };
        render();
      }
    });
    const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
    const content = buildPopoverContent({
      title: `${playerLabel(pawn.owner)} pawn`,
      meta: `${pawn.charges} ${pluralize(pawn.charges, "charge")}`,
      owner: pawn.owner,
      note: empowerBonus > 0 ? `Empowered: +${empowerBonus} power in combat` : void 0,
      items
    });
    hideTurnBanner();
    openPopover(anchor, `${playerLabel(pawn.owner)} pawn actions`, content);
  }
  function openTokenMenu(token, anchor) {
    const definition = CONFIG.tokens[token.type];
    const items = [];
    if (token.consumed && token.type !== "empower") {
      items.push({
        icon: ICONS.flip,
        label: "Flip",
        detail: "Return to active face",
        owner: token.owner,
        onSelect: () => performAction({ kind: "tokenFlip", tokenId: token.id })
      });
    }
    const stepTargets = getTokenStepTargets(game, token.id, CONFIG);
    items.push({
      icon: ICONS.step,
      label: "Move",
      detail: stepTargets.length > 0 ? "One cell along its action line" : "No free adjacent action cell",
      owner: token.owner,
      disabled: stepTargets.length === 0,
      onSelect: () => {
        mode = { kind: "tokenStep", tokenId: token.id };
        render();
      }
    });
    const swapTargets = getSwapTargets(game, token.id);
    items.push({
      icon: ICONS.swap,
      label: "Invert",
      detail: swapTargets.length > 0 ? "Swap with another of your tokens" : "No other token placed",
      owner: token.owner,
      disabled: swapTargets.length === 0,
      onSelect: () => {
        mode = { kind: "tokenSwap", tokenId: token.id };
        render();
      }
    });
    const metaTone = token.consumed ? "consumed" : definition.passive ? "passive" : "active";
    const meta = metaTone === "consumed" ? "Consumed" : metaTone === "passive" ? "Passive" : "Active";
    let empowerNote;
    if (token.type === "empower") {
      const zone = getTokenZone(token, CONFIG);
      const axis = zone ? getAlignedLineAxis(zone) : null;
      const coords = tokenCoord(token);
      if (axis && coords) {
        const number = axis === "row" ? coords.row : coords.col;
        const line = lineName(axis, number);
        const preposition = axis === "row" ? "on" : "in";
        empowerNote = `Own pawns ${preposition} ${line}: +${CONFIG.rules.empowerBonus} power in combat`;
      }
    }
    const content = buildPopoverContent({
      title: `${definition.name} token`,
      meta,
      metaTone,
      owner: token.owner,
      note: empowerNote,
      items
    });
    hideTurnBanner();
    openPopover(anchor, `${definition.name} token actions`, content);
  }
  function openModal(content, options) {
    closePopover();
    clearToast();
    hideTurnBanner();
    modal.replaceChildren(content);
    modal.setAttribute("aria-label", options.label);
    modalLayer.hidden = false;
    modalOpen = true;
    modalDismissible = options.dismissible;
    syncInert();
    modal.focus({ preventScroll: true });
  }
  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false;
    modalDismissible = false;
    modalLayer.hidden = true;
    modal.replaceChildren();
    syncInert();
  }
  function makeButton(className, label, onClick) {
    const button = make("button", className, label);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }
  function openResetConfirm() {
    if (modalOpen) return;
    const guestReset = isGuest();
    const resetCopy = guestReset ? "This asks the host to reset the board, hands and undo history for both players." : playContext.kind === "online" ? "The board, hands and undo history will be reset for both players." : "The board, hands and undo history will be reset to the initial setup.";
    const content = make("div", "modal-content");
    content.append(
      make("span", "modal-kicker", "Restart match"),
      make("h2", "modal-title", "Start over?"),
      make("p", "modal-text", resetCopy)
    );
    const actions = make("div", "modal-actions");
    actions.append(
      makeButton(
        "btn btn-primary",
        guestReset ? "Ask host to restart" : "Restart match",
        () => resetGame()
      ),
      makeButton("btn btn-secondary", "Keep playing", () => closeModal())
    );
    content.appendChild(actions);
    openModal(content, { dismissible: true, label: "Restart match" });
  }
  function openGameOverModal(winner) {
    const content = make("div", "modal-content");
    const isDraw = winner === "draw";
    const topAlive = game.pawns.some((pawn) => pawn.owner === "top");
    const bottomAlive = game.pawns.some((pawn) => pawn.owner === "bottom");
    const bothAlive = topAlive && bottomAlive;
    const scoreTieDraw = isDraw && bothAlive && game.scores.top >= CONFIG.zones.winScore && game.scores.bottom >= CONFIG.zones.winScore && game.scores.top === game.scores.bottom;
    const emblem = make("div", `modal-emblem${isDraw ? " is-draw" : ` player-${winner}`}`);
    if (isDraw) {
      emblem.append(
        make("span", "emblem-dot player-top"),
        make("span", "emblem-dot player-bottom")
      );
    } else {
      const icon = make("span", "emblem-icon");
      icon.innerHTML = ICONS.trophy;
      icon.setAttribute("aria-hidden", "true");
      emblem.appendChild(icon);
    }
    const solo = playContext.kind === "solo" ? playContext : null;
    const humanWon = solo !== null && !isDraw && winner === solo.humanSide;
    const titleText = isDraw ? scoreTieDraw ? "Draw" : "Stalemate" : solo !== null ? humanWon ? "You win" : `${AI_CONFIG.label} wins` : `${playerLabel(winner)} wins`;
    const kickerText = isDraw ? "Draw" : "Game over";
    const title = make("h2", `modal-title${isDraw ? "" : ` player-${winner}`}`, titleText);
    const text = isDraw ? !topAlive && !bottomAlive ? "Both armies were destroyed." : scoreTieDraw ? `Scores are level at ${game.scores.top}.` : `No legal manoeuvre remains for ${playerLabel(otherPlayer(game.currentPlayer))}.` : bothAlive ? solo !== null ? humanWon ? `You reached ${game.scores[winner]} points.` : `${AI_CONFIG.label} reached ${game.scores[winner]} points.` : `${playerLabel(winner)} reached ${game.scores[winner]} points.` : solo !== null ? humanWon ? `${AI_CONFIG.label} has no pawns left.` : "You have no pawns left." : `${playerLabel(otherPlayer(winner))} has no pawns left.`;
    content.append(
      emblem,
      make("span", "modal-kicker", kickerText),
      title,
      make("p", "modal-text", text)
    );
    const actions = make("div", "modal-actions");
    actions.appendChild(makeButton("btn btn-primary", "Play again", () => resetGame()));
    if (hasUndoAvailable()) {
      actions.appendChild(
        makeButton("btn btn-secondary", "Undo last manoeuvre", () => undoLast())
      );
    }
    actions.appendChild(
      makeButton("btn btn-ghost", "Back to menu", () => leaveCurrentSession())
    );
    content.appendChild(actions);
    const label = isDraw ? scoreTieDraw ? "Draw \u2014 score tie" : "Draw \u2014 stalemate" : `Game over \u2014 ${titleText}`;
    openModal(content, { dismissible: false, label });
  }
  function clearInviteQuery() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("join")) return;
      url.searchParams.delete("join");
      window.history.replaceState(null, "", url.toString());
    } catch {
    }
  }
  function renderSessionBar() {
    app.dataset.perspective = playContext.kind === "online" && playContext.side === "top" ? "top" : "bottom";
    if (playContext.kind === "home") {
      onlineBar.hidden = true;
      onlineLabel.textContent = "";
      return;
    }
    onlineBar.hidden = false;
    if (playContext.kind === "local") {
      onlineBar.dataset.mode = "local";
      onlineLabel.textContent = "Local mode \xB7 pass & play";
      leaveMatchBtn.textContent = "Menu";
      return;
    }
    if (playContext.kind === "solo") {
      onlineBar.dataset.mode = "solo";
      onlineLabel.textContent = `Single player \xB7 you are ${playerLabel(playContext.humanSide)}`;
      leaveMatchBtn.textContent = "Menu";
      return;
    }
    onlineBar.dataset.mode = "online";
    onlineLabel.replaceChildren(
      make("strong", "", playContext.code),
      document.createTextNode(` \xB7 you are ${playerLabel(playContext.side)}`)
    );
    leaveMatchBtn.textContent = "Leave";
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
  var copyFlashTimers = /* @__PURE__ */ new WeakMap();
  function flashButtonLabel(button, flash, restore) {
    const existing = copyFlashTimers.get(button);
    if (existing !== void 0) window.clearTimeout(existing);
    button.textContent = flash;
    const timer = window.setTimeout(() => {
      copyFlashTimers.delete(button);
      if (button.isConnected) button.textContent = restore;
    }, 1600);
    copyFlashTimers.set(button, timer);
  }
  function makeCopyButton(className, label, text) {
    const button = makeButton(className, label, () => {
      void copyText(text).then((copied) => {
        flashButtonLabel(button, copied ? "Copied!" : "Copy failed", label);
      });
    });
    return button;
  }
  function cancelPendingSetup() {
    if (pendingAttempt) {
      const attempt = pendingAttempt;
      pendingAttempt = null;
      attempt.controller.abort();
    }
    if (pendingHost) {
      const host = pendingHost;
      pendingHost = null;
      host.close();
    }
  }
  function beginAttempt(title, text) {
    cancelPendingSetup();
    const attempt = {
      token: ++attemptCounter,
      controller: new AbortController()
    };
    pendingAttempt = attempt;
    const content = make("div", "modal-content connecting-modal");
    const status = make("div", "lobby-status");
    const spinner = make("span", "spinner");
    spinner.setAttribute("aria-hidden", "true");
    status.append(spinner, make("span", "", "Connecting\u2026"));
    content.append(
      make("span", "modal-kicker", "Online play"),
      make("h2", "modal-title", title),
      make("p", "modal-text", text),
      status
    );
    const actions = make("div", "modal-actions");
    actions.appendChild(
      makeButton("btn btn-ghost", "Cancel", () => {
        if (pendingAttempt !== attempt) return;
        pendingAttempt = null;
        attempt.controller.abort();
        showHome();
      })
    );
    content.appendChild(actions);
    openModal(content, { dismissible: false, label: title });
    return attempt;
  }
  function showHome(options = {}) {
    cancelPendingSetup();
    cancelComputerMove();
    waitingForHost = false;
    playContext = { kind: "home" };
    renderSessionBar();
    const content = make("div", "modal-content home-modal");
    const emblem = make("div", "modal-emblem is-draw home-emblem");
    emblem.setAttribute("aria-hidden", "true");
    emblem.append(
      make("span", "emblem-dot player-top"),
      make("span", "emblem-dot player-bottom")
    );
    content.append(
      emblem,
      make("span", "modal-kicker", "Dice-pawn tactics"),
      make("h2", "modal-title", "WarGame"),
      make(
        "p",
        "modal-text",
        "Play against the computer, share one phone with a friend, or start an online match."
      )
    );
    if (options.notice) {
      content.appendChild(make("p", "home-notice is-error", options.notice));
    }
    const actions = make("div", "home-actions");
    actions.appendChild(
      makeButton("btn btn-primary", "Play against computer", () => {
        startSoloGame();
      })
    );
    actions.appendChild(
      makeButton("btn btn-secondary", "Create online match", () => {
        void createOnlineMatch();
      })
    );
    actions.appendChild(
      makeButton("btn btn-secondary", "Play locally on one phone", () => {
        startLocalGame();
      })
    );
    const join = make("div", "home-join");
    const joinLabel = make("label", "home-join-label", "Or join an online match with a code");
    joinLabel.htmlFor = "homeJoinCode";
    const input = make("input", "code-input");
    input.id = "homeJoinCode";
    input.type = "text";
    input.inputMode = "text";
    input.maxLength = 8;
    input.placeholder = "ABC123";
    input.autocomplete = "off";
    input.setAttribute("autocapitalize", "characters");
    input.setAttribute("aria-label", "Match code");
    input.spellcheck = false;
    input.value = normalizeMatchCode(options.prefillCode ?? "").slice(0, MATCH_CODE_LENGTH);
    input.addEventListener("input", () => {
      input.value = normalizeMatchCode(input.value).slice(0, MATCH_CODE_LENGTH);
    });
    const joinButton = makeButton("btn btn-secondary btn-compact", "Join", () => {
      void joinOnlineMatch(input.value);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      joinButton.click();
    });
    const joinRow = make("div", "home-join-row");
    joinRow.append(input, joinButton);
    join.append(joinLabel, joinRow);
    actions.appendChild(join);
    content.appendChild(actions);
    openModal(content, { dismissible: false, label: "WarGame menu" });
  }
  function startLocalGame() {
    cancelPendingSetup();
    cancelComputerMove();
    waitingForHost = false;
    onlineCanUndo = false;
    mode = null;
    playContext = { kind: "local" };
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    history = [];
    game = createInitialState(CONFIG);
    cancelScoringAnimation();
    clearInviteQuery();
    render();
    showTurnBanner(game.currentPlayer);
  }
  function startSoloGame() {
    cancelPendingSetup();
    cancelComputerMove();
    waitingForHost = false;
    onlineCanUndo = false;
    mode = null;
    playContext = {
      kind: "solo",
      humanSide: SOLO_HUMAN_SIDE,
      computerSide: otherPlayer(SOLO_HUMAN_SIDE)
    };
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    history = [];
    game = createInitialState(CONFIG);
    cancelScoringAnimation();
    clearInviteQuery();
    render();
    showTurnBanner(game.currentPlayer);
    scheduleComputerMoveIfNeeded();
  }
  function showHostLobby(host) {
    const inviteUrl = buildInviteUrl(window.location.href, host.code);
    const content = make("div", "modal-content lobby-modal");
    content.append(
      make("span", "modal-kicker", "Online match"),
      make("h2", "modal-title", "Waiting for opponent"),
      make("p", "modal-text", "Share this code or send the invite link to a friend."),
      make("div", "match-code", host.code)
    );
    const hostname = window.location.hostname;
    const localOnly = window.location.protocol === "file:" || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
    if (localOnly) {
      content.appendChild(
        make(
          "p",
          "home-notice",
          "This page is running locally, so the invite link only works on this machine. Share the code, or use a public URL such as GitHub Pages."
        )
      );
    }
    const status = make("div", "lobby-status");
    const spinner = make("span", "spinner");
    spinner.setAttribute("aria-hidden", "true");
    status.append(spinner, make("span", "", "Waiting for an opponent\u2026"));
    content.appendChild(status);
    const actions = make("div", "modal-actions");
    actions.append(
      makeCopyButton("btn btn-primary", "Copy invite link", inviteUrl),
      makeCopyButton("btn btn-secondary", "Copy code", host.code),
      makeButton("btn btn-ghost", "Cancel", () => {
        if (pendingHost === host) {
          pendingHost = null;
          host.close();
        }
        showHome();
      })
    );
    content.appendChild(actions);
    content.appendChild(
      make(
        "p",
        "lobby-hint",
        "Keep this tab open while you wait. Your browser hosts the match."
      )
    );
    openModal(content, { dismissible: false, label: "Waiting for opponent" });
  }
  function startHostSession(host) {
    pendingHost = null;
    cancelComputerMove();
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    waitingForHost = false;
    onlineCanUndo = false;
    history = [];
    game = createInitialState(CONFIG);
    cancelScoringAnimation();
    playContext = {
      kind: "online",
      role: "host",
      code: host.code,
      link: host,
      side: HOST_SIDE
    };
    host.send({
      t: "welcome",
      v: PROTOCOL_VERSION,
      code: host.code,
      state: game,
      canUndo: false
    });
    clearInviteQuery();
    render();
    showTurnBanner(game.currentPlayer);
  }
  function startGuestSession(link, welcome) {
    cancelComputerMove();
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    waitingForHost = false;
    history = [];
    onlineCanUndo = welcome.canUndo;
    game = welcome.state;
    cancelScoringAnimation();
    playContext = {
      kind: "online",
      role: "guest",
      code: link.code,
      link,
      side: GUEST_SIDE
    };
    clearInviteQuery();
    render();
    showTurnBanner(game.currentPlayer);
  }
  async function createOnlineMatch() {
    const attempt = beginAttempt("Creating match", "Reserving a match code and opening a lobby\u2026");
    const events = {
      onGuestJoined: () => {
        if (!pendingHost) return;
        startHostSession(pendingHost);
      },
      onGuestMessage: (message) => {
        if (isHost()) handleClientMessage(message);
      },
      onGuestLeft: () => {
        if (isHost()) handleConnectionLost("Your opponent left or disconnected.");
      }
    };
    try {
      const host = await createHostLink(events, attempt.controller.signal);
      if (pendingAttempt !== attempt) {
        host.close();
        return;
      }
      pendingAttempt = null;
      pendingHost = host;
      showHostLobby(host);
    } catch (error) {
      if (pendingAttempt !== attempt) return;
      pendingAttempt = null;
      if (isAbortError(error)) {
        showHome();
        return;
      }
      showHome({
        notice: error instanceof Error ? error.message : "Couldn't create a match. Try again."
      });
    }
  }
  async function joinOnlineMatch(rawCode) {
    const code = matchCodeFromInput(rawCode);
    if (!code) {
      showHome({
        prefillCode: normalizeMatchCode(rawCode).slice(0, MATCH_CODE_LENGTH),
        notice: "That code doesn't look right. Enter the 6-character code from the host."
      });
      return;
    }
    const attempt = beginAttempt("Joining match", `Connecting to match ${code}\u2026`);
    const events = {
      onMessage: (message) => {
        if (isGuest()) handleHostMessage(message);
      },
      onClosed: (message) => {
        if (isGuest()) handleConnectionLost(message);
      }
    };
    try {
      const joined = await joinMatch(code, events, attempt.controller.signal);
      if (pendingAttempt !== attempt) {
        joined.link.close();
        return;
      }
      pendingAttempt = null;
      startGuestSession(joined.link, joined.welcome);
    } catch (error) {
      if (pendingAttempt !== attempt) return;
      pendingAttempt = null;
      if (isAbortError(error)) {
        showHome();
        return;
      }
      showHome({
        prefillCode: code,
        notice: error instanceof Error ? error.message : "Couldn't join that match. Try again."
      });
    }
  }
  function openLeaveConfirm() {
    if (modalOpen || playContext.kind !== "online") return;
    const content = make("div", "modal-content");
    content.append(
      make("span", "modal-kicker", "Online match"),
      make("h2", "modal-title", "Leave match?"),
      make(
        "p",
        "modal-text",
        playContext.role === "host" ? "Leaving ends the match for your opponent too." : "You'll disconnect from the host, and this match can't be rejoined."
      )
    );
    const actions = make("div", "modal-actions");
    actions.append(
      makeButton("btn btn-primary", "Leave match", () => leaveCurrentSession()),
      makeButton("btn btn-secondary", "Keep playing", () => closeModal())
    );
    content.appendChild(actions);
    openModal(content, { dismissible: true, label: "Leave match" });
  }
  function openLocalLeaveConfirm() {
    if (modalOpen || playContext.kind !== "local" && playContext.kind !== "solo") return;
    const solo = playContext.kind === "solo";
    const content = make("div", "modal-content");
    content.append(
      make("span", "modal-kicker", solo ? "Single player" : "Local mode"),
      make("h2", "modal-title", "Back to menu?"),
      make("p", "modal-text", "The current board and undo history will be lost.")
    );
    const actions = make("div", "modal-actions");
    actions.append(
      makeButton("btn btn-primary", "Back to menu", () => leaveCurrentSession()),
      makeButton("btn btn-secondary", "Keep playing", () => closeModal())
    );
    content.appendChild(actions);
    openModal(content, { dismissible: true, label: "Back to menu" });
  }
  function leaveCurrentSession() {
    const context = playContext;
    cancelComputerMove();
    playContext = { kind: "home" };
    waitingForHost = false;
    onlineCanUndo = false;
    mode = null;
    if (context.kind === "online") {
      try {
        context.link.close();
      } catch {
      }
    }
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    history = [];
    game = createInitialState(CONFIG);
    cancelScoringAnimation();
    cancelPendingSetup();
    render();
    showHome();
  }
  function openDisconnectedModal(message) {
    const content = make("div", "modal-content");
    content.append(
      make("span", "modal-kicker", "Online match"),
      make("h2", "modal-title", "Match ended"),
      make("p", "modal-text", message)
    );
    const actions = make("div", "modal-actions");
    actions.appendChild(makeButton("btn btn-primary", "Back to menu", () => leaveCurrentSession()));
    content.appendChild(actions);
    openModal(content, { dismissible: false, label: "Match ended" });
  }
  function handleConnectionLost(message) {
    waitingForHost = false;
    mode = null;
    closePopover();
    cancelScoringAnimation();
    render();
    openDisconnectedModal(message);
  }
  function broadcastHostState(effect) {
    if (playContext.kind !== "online" || playContext.role !== "host") return;
    playContext.link.send({
      t: "state",
      state: game,
      canUndo: history.length > 0,
      effect
    });
  }
  function handleClientMessage(message) {
    if (!isHost()) return;
    switch (message.t) {
      case "action":
        performAction(message.action, { fromRemote: true });
        break;
      case "undo":
        if (history.length === 0) broadcastHostState({ kind: "sync" });
        else undoLast();
        break;
      case "reset":
        resetGame();
        break;
    }
  }
  function handleHostMessage(message) {
    if (!isGuest()) return;
    if (message.t === "state") {
      applyRemoteState(message);
      return;
    }
    if (message.t === "reject") {
      showToast(message.error, { kind: "error", durationMs: CONFIG.ui.toastMs + 700 });
    }
  }
  function applyRemoteState(message) {
    if (!isGuest()) return;
    waitingForHost = false;
    onlineCanUndo = message.canUndo;
    const effect = message.effect;
    if (effect.kind === "action") {
      const before = game;
      closePopover();
      closeModal();
      clearToast();
      hideTurnBanner();
      mode = null;
      game = message.state;
      const scoringEvent = effect.events.find(
        (event) => event.type === "roundScored"
      );
      const animateScoring = scoringEvent !== void 0 && roundChangesZoneValues(before, message.state);
      if (animateScoring && scoringEvent) {
        displayScores = { top: scoringEvent.scoresBefore.top, bottom: scoringEvent.scoresBefore.bottom };
        displayRound = scoringEvent.round;
      } else {
        cancelScoringAnimation();
      }
      updateZoneBonusPops(before, game);
      if (animateScoring && scoringEvent) {
        startScoringAnimation(scoringEvent, before, message.state, () => {
          handleResult(
            { state: game, events: effect.events, combat: effect.combat },
            { skipCombatToast: true }
          );
        });
      }
      render();
      if (animateScoring && scoringEvent) {
        if (effect.combat) showCombatToast(effect.combat);
      } else {
        handleResult({ state: game, events: effect.events, combat: effect.combat });
      }
      return;
    }
    game = message.state;
    cancelScoringAnimation();
    closePopover();
    hideTurnBanner();
    mode = null;
    if (effect.kind === "undo") {
      closeModal();
      clearToast();
      render();
      showToast("Manoeuvre undone.", { kind: "info" });
    } else if (effect.kind === "reset") {
      closeModal();
      clearToast();
      render();
      showTurnBanner(game.currentPlayer);
    } else {
      render();
    }
  }
  function handleResult(result, options = {}) {
    const turnStarted = result.events.find(
      (event) => event.type === "turnStarted"
    );
    const autoPassed = result.events.find(
      (event) => event.type === "autoPassed"
    );
    if (result.state.winner !== null) {
      openGameOverModal(result.state.winner);
      return;
    }
    if (!options.skipCombatToast && result.combat) {
      showCombatToast(result.combat);
    } else if (autoPassed) {
      showToast(
        `${playerLabel(autoPassed.player)} has no legal manoeuvres left \u2014 turn skipped.`,
        { kind: "info", durationMs: CONFIG.ui.toastMs + 500 }
      );
    }
    if (turnStarted) showTurnBanner(turnStarted.player);
  }
  function buildComputerMoveHighlight(action, before, after) {
    const fromCells = /* @__PURE__ */ new Set();
    const toCells = /* @__PURE__ */ new Set();
    const slides = [];
    let description = "Computer made a manoeuvre.";
    const addTokenCell = (token, cells) => {
      const coord = token ? tokenCoord(token) : null;
      if (coord) cells.add(coordKey(coord));
    };
    switch (action.kind) {
      case "pawnMove": {
        const pawn = findPawn(before, action.pawnId);
        if (pawn) {
          const fromKey = coordKey(pawn);
          fromCells.add(fromKey);
          slides.push({ pieceId: pawn.id, kind: "pawn", fromKey });
        }
        toCells.add(coordKey(action.to));
        description = "Computer moved a pawn.";
        break;
      }
      case "tokenActivate": {
        const pawn = findPawn(before, action.pawnId);
        const token = findToken(before, action.tokenId);
        const tokenName = token ? CONFIG.tokens[token.type].name : "";
        if (pawn) fromCells.add(coordKey(pawn));
        addTokenCell(token, toCells);
        if (token?.type === "charge") {
          description = "Computer used Charge on a pawn.";
        } else if (token?.type === "split") {
          if (action.to) toCells.add(coordKey(action.to));
          description = "Computer split a pawn.";
        } else if (token?.type === "attack") {
          const target = (action.targetPawnId ? findPawn(before, action.targetPawnId) : void 0) ?? (action.targetPawnId ? findPawn(after, action.targetPawnId) : void 0);
          if (target) toCells.add(coordKey(target));
          description = "Computer attacked with a pawn.";
        } else {
          description = tokenName ? `Computer used ${tokenName}.` : "Computer activated a token.";
        }
        break;
      }
      case "tokenPlace": {
        const token = findToken(before, action.tokenId) ?? findToken(after, action.tokenId);
        const tokenName = token ? CONFIG.tokens[token.type].name : "";
        toCells.add(coordKey(action.to));
        description = tokenName ? `Computer placed ${articleFor(tokenName)} ${tokenName} token.` : "Computer placed a token.";
        break;
      }
      case "tokenStep": {
        const token = findToken(before, action.tokenId);
        const coord = token ? tokenCoord(token) : null;
        if (token && coord) {
          const fromKey = coordKey(coord);
          fromCells.add(fromKey);
          slides.push({ pieceId: token.id, kind: "token", fromKey });
        }
        toCells.add(coordKey(action.to));
        const tokenName = token ? CONFIG.tokens[token.type].name : "";
        description = tokenName ? `Computer moved ${articleFor(tokenName)} ${tokenName} token.` : "Computer moved a token.";
        break;
      }
      case "tokenFlip": {
        const token = findToken(before, action.tokenId) ?? findToken(after, action.tokenId);
        addTokenCell(token, toCells);
        const tokenName = token ? CONFIG.tokens[token.type].name : "";
        description = tokenName ? `Computer flipped ${articleFor(tokenName)} ${tokenName} token.` : "Computer flipped a token.";
        break;
      }
      case "tokenSwap": {
        for (const tokenId of [action.tokenId, action.withTokenId]) {
          const token = findToken(before, tokenId);
          const coord = token ? tokenCoord(token) : null;
          if (!token || !coord) continue;
          const fromKey = coordKey(coord);
          toCells.add(fromKey);
          slides.push({ pieceId: token.id, kind: "token", fromKey });
        }
        description = "Computer inverted two tokens.";
        break;
      }
    }
    return { fromCells, toCells, slides, description };
  }
  function clearComputerMoveHighlight() {
    if (lastComputerMoveTimer !== void 0) {
      window.clearTimeout(lastComputerMoveTimer);
      lastComputerMoveTimer = void 0;
    }
    lastComputerMove = null;
  }
  function startComputerMoveHighlight(highlight) {
    clearComputerMoveHighlight();
    lastComputerMove = highlight;
    lastComputerMoveTimer = window.setTimeout(() => {
      lastComputerMoveTimer = void 0;
      lastComputerMove = null;
      if (!scoringActive) render();
    }, CONFIG.ui.computerMoveHighlightMs);
  }
  function animateComputerMoveSlides(highlight) {
    if (highlight.slides.length === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const slide of highlight.slides) {
      const pieceSelector = slide.kind === "pawn" ? ".pawn" : ".action-token";
      const piece = board.querySelector(
        `${pieceSelector}[data-piece-id="${slide.pieceId}"]`
      );
      const fromCell = board.querySelector(
        `.cell[data-cell-key="${slide.fromKey}"]`
      );
      const toCell = piece?.closest(".cell") ?? null;
      if (!piece || !fromCell || !toCell) continue;
      if (typeof piece.animate !== "function") continue;
      const dx = fromCell.offsetLeft - toCell.offsetLeft;
      const dy = fromCell.offsetTop - toCell.offsetTop;
      if (dx === 0 && dy === 0) continue;
      piece.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
        { duration: 280, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }
      );
    }
  }
  function cancelComputerMove() {
    if (computerTimer !== void 0) {
      window.clearTimeout(computerTimer);
      computerTimer = void 0;
    }
    computerToken += 1;
    computerThinking = false;
    clearComputerMoveHighlight();
  }
  function scheduleComputerMoveIfNeeded(delayMs = AI_CONFIG.moveDelayMs) {
    if (playContext.kind !== "solo") return;
    if (scoringActive) return;
    if (game.winner !== null) return;
    if (game.currentPlayer !== playContext.computerSide) return;
    if (computerTimer !== void 0) return;
    const token = ++computerToken;
    computerThinking = true;
    render();
    const run = () => {
      computerTimer = void 0;
      if (token !== computerToken) return;
      if (playContext.kind !== "solo" || scoringActive || game.winner !== null || game.currentPlayer !== playContext.computerSide) {
        computerThinking = false;
        render();
        return;
      }
      if (modalOpen) {
        computerTimer = window.setTimeout(run, AI_CONFIG.moveDelayMs);
        return;
      }
      const result = chooseComputerMove(game, CONFIG, {
        maxDepth: AI_CONFIG.maxDepth,
        timeBudgetMs: AI_CONFIG.timeBudgetMs,
        temperature: AI_CONFIG.temperature,
        weights: AI_CONFIG.weights
      });
      if (token !== computerToken) return;
      computerThinking = false;
      if (!result.move) {
        render();
        return;
      }
      performAction(result.move, { fromComputer: true });
    };
    computerTimer = window.setTimeout(run, delayMs);
  }
  function performAction(action, options = {}) {
    const fromRemote = options.fromRemote === true;
    const fromComputer = options.fromComputer === true;
    const context = playContext;
    if (scoringActive) return;
    if (!fromRemote && !fromComputer) {
      if (modalOpen || game.winner !== null) return;
      if (context.kind === "online" && context.side !== game.currentPlayer) {
        showToast(`Waiting for ${playerLabel(game.currentPlayer)}\u2026`, { kind: "info" });
        return;
      }
      if (context.kind === "online" && waitingForHost) return;
      if (context.kind === "solo" && (context.humanSide !== game.currentPlayer || computerThinking)) {
        return;
      }
      if (context.kind === "online" && context.role === "guest") {
        waitingForHost = true;
        closePopover();
        clearToast();
        hideTurnBanner();
        mode = null;
        render();
        context.link.send({ t: "action", action });
        return;
      }
    }
    const before = game;
    const result = applyAction(game, action, CONFIG);
    if (!result.ok) {
      if (fromRemote) {
        if (context.kind === "online" && context.role === "host") {
          context.link.send({ t: "reject", error: result.error });
          context.link.send({
            t: "state",
            state: game,
            canUndo: history.length > 0,
            effect: { kind: "sync" }
          });
        }
      } else if (fromComputer) {
        showToast("The computer could not make a move.", { kind: "error" });
      } else {
        showToast(result.error, { kind: "error" });
      }
      return;
    }
    closePopover();
    if (fromRemote) closeModal();
    const keepCombatToast = fromComputer && toastHost.querySelector(".toast-combat") !== null;
    if (!keepCombatToast) clearToast();
    hideTurnBanner();
    mode = null;
    waitingForHost = false;
    game = result.state;
    history.push(before);
    if (history.length > CONFIG.ui.historyLimit) {
      history.splice(0, history.length - CONFIG.ui.historyLimit);
    }
    const scoringEvent = result.events.find(
      (event) => event.type === "roundScored"
    );
    const animateScoring = scoringEvent !== void 0 && roundChangesZoneValues(before, result.state);
    if (animateScoring && scoringEvent) {
      displayScores = {
        top: scoringEvent.scoresBefore.top,
        bottom: scoringEvent.scoresBefore.bottom
      };
      displayRound = scoringEvent.round;
    } else {
      syncScoreDisplayFromGame();
    }
    updateZoneBonusPops(before, game);
    let shownComputerMove = null;
    if (fromComputer) {
      if (result.state.winner === null) {
        shownComputerMove = buildComputerMoveHighlight(action, before, result.state);
        startComputerMoveHighlight(shownComputerMove);
      } else {
        clearComputerMoveHighlight();
      }
    } else {
      clearComputerMoveHighlight();
    }
    const nextComputerDelay = fromComputer ? CONFIG.ui.computerMoveHighlightMs : AI_CONFIG.moveDelayMs;
    if (animateScoring && scoringEvent) {
      startScoringAnimation(scoringEvent, before, result.state, () => {
        handleResult(result, { skipCombatToast: true });
        scheduleComputerMoveIfNeeded(nextComputerDelay);
      });
    }
    render();
    broadcastHostState({ kind: "action", events: result.events, combat: result.combat });
    if (shownComputerMove) {
      const autoPassed = result.events.some((event) => event.type === "autoPassed");
      if (result.combat === null && !autoPassed && toastHost.childElementCount === 0) {
        showToast(shownComputerMove.description, {
          kind: "info",
          durationMs: CONFIG.ui.computerMoveHighlightMs
        });
      }
      animateComputerMoveSlides(shownComputerMove);
    }
    if (animateScoring && scoringEvent) {
      if (result.combat) showCombatToast(result.combat);
    } else {
      handleResult(result);
      scheduleComputerMoveIfNeeded(nextComputerDelay);
    }
  }
  function resetGame() {
    if (scoringActive) return;
    const context = playContext;
    if (context.kind === "online" && context.role === "guest") {
      if (waitingForHost) return;
      waitingForHost = true;
      closePopover();
      closeModal();
      clearToast();
      hideTurnBanner();
      mode = null;
      render();
      context.link.send({ t: "reset" });
      return;
    }
    cancelComputerMove();
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    waitingForHost = false;
    onlineCanUndo = false;
    history = [];
    game = createInitialState(CONFIG);
    cancelScoringAnimation();
    render();
    showTurnBanner(game.currentPlayer);
    broadcastHostState({ kind: "reset" });
    scheduleComputerMoveIfNeeded();
  }
  function undoLast() {
    if (scoringActive) return;
    const context = playContext;
    if (context.kind === "online" && context.role === "guest") {
      if (waitingForHost || !onlineCanUndo) return;
      waitingForHost = true;
      closePopover();
      closeModal();
      clearToast();
      hideTurnBanner();
      mode = null;
      render();
      context.link.send({ t: "undo" });
      return;
    }
    if (context.kind === "solo") {
      cancelComputerMove();
      if (history.length === 0) return;
      let previous2 = history.pop();
      while (history.length > 0 && previous2 !== void 0 && !(previous2.currentPlayer === context.humanSide && previous2.manoeuvresLeft === CONFIG.rules.manoeuvresPerTurn && previous2.winner === null)) {
        previous2 = history.pop();
      }
      if (!previous2) return;
      closePopover();
      closeModal();
      clearToast();
      hideTurnBanner();
      mode = null;
      game = previous2;
      cancelScoringAnimation();
      render();
      showToast("Turn rolled back.", { kind: "info" });
      scheduleComputerMoveIfNeeded();
      return;
    }
    const previous = history.pop();
    if (!previous) return;
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    game = previous;
    cancelScoringAnimation();
    render();
    showToast("Manoeuvre undone.", { kind: "info" });
    broadcastHostState({ kind: "undo" });
  }
  function cancelMode() {
    if (mode === null || scoringActive) return;
    mode = null;
    hideTurnBanner();
    render();
  }
  function rejectTarget() {
    showToast("Choose a highlighted option.", { kind: "error" });
  }
  function selectHandToken(token) {
    if (modalOpen || scoringActive || game.winner !== null) return;
    if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
      return;
    }
    if (playContext.kind === "solo" && (playContext.humanSide !== game.currentPlayer || computerThinking)) {
      return;
    }
    if (token.owner !== game.currentPlayer) return;
    hideTurnBanner();
    if (mode?.kind === "tokenPlace" && mode.tokenId === token.id) {
      mode = null;
      render();
      return;
    }
    const cells = getPlacementCells(game, token.id, CONFIG);
    if (cells.length === 0) {
      showToast("There is no empty action cell for this token.", { kind: "error" });
      return;
    }
    closePopover();
    mode = { kind: "tokenPlace", tokenId: token.id };
    render();
  }
  function handleHandClick(event) {
    const target = event.target;
    if (!(target instanceof Element) || modalOpen || scoringActive || game.winner !== null) return;
    if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
      return;
    }
    if (playContext.kind === "solo" && (playContext.humanSide !== game.currentPlayer || computerThinking)) {
      return;
    }
    const button = target.closest(".hand-token");
    if (!button || button.disabled) return;
    const tokenId = button.dataset.tokenId;
    if (!tokenId) return;
    const token = findToken(game, tokenId);
    if (token) selectHandToken(token);
  }
  function handleBoardClick(event) {
    const target = event.target;
    if (!(target instanceof Element) || modalOpen || scoringActive || game.winner !== null) return;
    if (playContext.kind === "online") {
      if (playContext.side !== game.currentPlayer) {
        showToast(`Waiting for ${playerLabel(game.currentPlayer)}\u2026`, { kind: "info" });
        return;
      }
      if (waitingForHost) return;
    }
    if (playContext.kind === "solo" && (playContext.humanSide !== game.currentPlayer || computerThinking)) {
      showToast("Computer is thinking\u2026", { kind: "info" });
      return;
    }
    const cell = target.closest(".cell");
    if (!cell || !board.contains(cell)) return;
    hideTurnBanner();
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    const coord = { row, col };
    const key = coordKey(coord);
    const clickedPawn = getPawnAt(game, row, col);
    const clickedToken = getTokenAt(game, row, col);
    if (mode) {
      const view = buildModeView(mode);
      switch (mode.kind) {
        case "pawnStep":
          if (view.targetCells.has(key)) {
            performAction({ kind: "pawnMove", pawnId: mode.pawnId, to: coord });
          } else {
            rejectTarget();
          }
          return;
        case "tokenSplit":
          if (view.targetCells.has(key)) {
            performAction({
              kind: "tokenActivate",
              pawnId: mode.pawnId,
              tokenId: mode.tokenId,
              to: coord
            });
          } else {
            rejectTarget();
          }
          return;
        case "tokenPlace":
          if (view.targetCells.has(key)) {
            performAction({ kind: "tokenPlace", tokenId: mode.tokenId, to: coord });
          } else {
            rejectTarget();
          }
          return;
        case "tokenStep":
          if (view.targetCells.has(key)) {
            performAction({ kind: "tokenStep", tokenId: mode.tokenId, to: coord });
          } else {
            rejectTarget();
          }
          return;
        case "tokenAttack":
          if (clickedPawn && view.targetPawnIds.has(clickedPawn.id)) {
            performAction({
              kind: "tokenActivate",
              pawnId: mode.pawnId,
              tokenId: mode.tokenId,
              targetPawnId: clickedPawn.id
            });
          } else {
            rejectTarget();
          }
          return;
        case "tokenSwap":
          if (clickedToken && view.targetTokenIds.has(clickedToken.id)) {
            performAction({
              kind: "tokenSwap",
              tokenId: mode.tokenId,
              withTokenId: clickedToken.id
            });
          } else {
            rejectTarget();
          }
          return;
      }
    }
    if (clickedPawn) {
      if (clickedPawn.owner !== game.currentPlayer) {
        showToast(`That pawn belongs to ${playerLabel(clickedPawn.owner)}.`, { kind: "error" });
        return;
      }
      openPawnMenu(clickedPawn, anchorRect(cell, ".pawn"));
      return;
    }
    if (clickedToken) {
      if (clickedToken.owner !== game.currentPlayer) {
        showToast(`That token belongs to ${playerLabel(clickedToken.owner)}.`, { kind: "error" });
        return;
      }
      openTokenMenu(clickedToken, anchorRect(cell, ".action-token"));
    }
  }
  function fitBoard() {
    fitFrame = 0;
    const availableWidth = boardSlot.clientWidth;
    const availableHeight = boardSlot.clientHeight;
    const size = Math.max(
      0,
      Math.floor(Math.min(availableWidth, availableHeight, CONFIG.ui.maxBoardPx))
    );
    board.style.setProperty("--board-size", `${size}px`);
  }
  function scheduleFit() {
    if (fitFrame !== 0) return;
    fitFrame = requestAnimationFrame(fitBoard);
  }
  function bindEvents() {
    undoBtn.addEventListener("click", () => {
      if (modalOpen || popoverOpen || scoringActive) return;
      undoLast();
    });
    resetBtn.addEventListener("click", () => {
      if (modalOpen || popoverOpen || scoringActive) return;
      openResetConfirm();
    });
    leaveMatchBtn.addEventListener("click", () => {
      if (modalOpen || popoverOpen || scoringActive) return;
      if (playContext.kind === "local" || playContext.kind === "solo") openLocalLeaveConfirm();
      else openLeaveConfirm();
    });
    cancelBtn.addEventListener("click", cancelMode);
    board.addEventListener("click", handleBoardClick);
    topHandSection.addEventListener("click", handleHandClick);
    bottomHandSection.addEventListener("click", handleHandClick);
    popoverScrim.addEventListener("click", closePopover);
    modalLayer.addEventListener("click", (event) => {
      if (event.target === modalLayer && modalDismissible) closeModal();
    });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (popoverOpen) {
        closePopover();
      } else if (modalOpen) {
        if (modalDismissible) closeModal();
      } else if (mode !== null) {
        cancelMode();
      }
    });
    window.addEventListener("resize", () => {
      closePopover();
      scheduleFit();
    });
    window.addEventListener("pagehide", () => {
      if (playContext.kind !== "online") return;
      try {
        playContext.link.close();
      } catch {
      }
    });
    window.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      if (playContext.kind === "online") {
        handleConnectionLost("The match ended when this page was left.");
      } else if (pendingHost || pendingAttempt) {
        showHome();
      }
    });
  }
  function initialJoinPrefill() {
    try {
      const raw = new URLSearchParams(window.location.search).get("join");
      if (!raw) return "";
      return normalizeMatchCode(raw).slice(0, MATCH_CODE_LENGTH);
    } catch {
      return "";
    }
  }
  function init() {
    applyTheme(CONFIG);
    undoBtn.innerHTML = ICONS.undo;
    resetBtn.innerHTML = ICONS.restart;
    topHandLabel.textContent = `${playerLabel("top")} hand`;
    bottomHandLabel.textContent = `${playerLabel("bottom")} hand`;
    topScoreLabel.textContent = playerLabel("top");
    bottomScoreLabel.textContent = playerLabel("bottom");
    topHandSection.setAttribute("aria-label", `${playerLabel("top")} player's hand`);
    bottomHandSection.setAttribute("aria-label", `${playerLabel("bottom")} player's hand`);
    bindEvents();
    render();
    showHome({ prefillCode: initialJoinPrefill() });
    const observer = new ResizeObserver(() => scheduleFit());
    observer.observe(boardSlot);
    observer.observe(app);
    if (document.fonts) {
      void document.fonts.ready.then(() => scheduleFit());
    }
  }
  init();
})();
//# sourceMappingURL=app.js.map
