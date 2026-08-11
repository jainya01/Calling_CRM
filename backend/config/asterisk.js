import AmiClient from "asterisk-manager";

const ami = new AmiClient(
  process.env.ASTERISK_AMI_PORT,
  process.env.ASTERISK_AMI_HOST,
  process.env.ASTERISK_AMI_USER,
  process.env.ASTERISK_AMI_PASSWORD,
);

ami.on("connect", () => {
  console.log("==================================");
  console.log("✅ AMI CONNECTED");
  console.log("==================================");
});

ami.on("disconnect", () => {
  console.log("==================================");
  console.log("❌ AMI DISCONNECTED");
  console.log("==================================");
});

ami.on("close", () => {
  console.log("==================================");
  console.log("❌ AMI CONNECTION CLOSED");
  console.log("==================================");
});

ami.on("error", (err) => {
  console.error("==================================");
  console.error("❌ AMI ERROR");
  console.error("==================================");
  console.error(err);
});

ami.on("response", (response) => {
  console.log("==================================");
  console.log("📡 AMI RESPONSE");
  console.log("==================================");
  console.log(JSON.stringify(response, null, 2));
});

ami.on("managerevent", (event) => {
  const eventName = event.Event;

  const importantEvents = [
    "OriginateResponse",
    "DialBegin",
    "DialEnd",
    "BridgeEnter",
    "BridgeLeave",
    "Hangup",
  ];

  if (!importantEvents.includes(eventName)) {
    return;
  }

  console.log("\n");
  console.log("==================================================");
  console.log(`📞 AMI CALL EVENT: ${eventName}`);
  console.log("==================================================");

  console.log(JSON.stringify(event, null, 2));

  console.log("==================================================");
  console.log("\n");

  if (eventName === "OriginateResponse") {
    console.log("🚀 ORIGINATE RESPONSE");

    console.log("ActionID       :", event.ActionID);
    console.log("Response       :", event.Response);
    console.log("Reason         :", event.Reason);
    console.log("Channel        :", event.Channel);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("CallerIDNum    :", event.CallerIDNum);
    console.log("CallerIDName   :", event.CallerIDName);
  }

  if (eventName === "DialBegin") {
    console.log("📲 DIAL BEGIN");

    console.log("Channel        :", event.Channel);
    console.log("Destination    :", event.DestChannel);
    console.log("DestinationExt :", event.DestExten);
    console.log("CallerIDNum    :", event.CallerIDNum);
    console.log("CallerIDName   :", event.CallerIDName);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("LinkedID       :", event.Linkedid);
  }

  if (eventName === "DialEnd") {
    console.log("📴 DIAL END");

    console.log("Channel        :", event.Channel);
    console.log("Destination    :", event.DestChannel);
    console.log("DialStatus     :", event.DialStatus);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("LinkedID       :", event.Linkedid);

    if (event.DialStatus === "ANSWER") {
      console.log("✅ CALL ANSWERED");
    }

    if (event.DialStatus === "NOANSWER") {
      console.log("📵 CALL NOT ANSWERED");
    }

    if (event.DialStatus === "BUSY") {
      console.log("🔴 CALL BUSY");
    }

    if (event.DialStatus === "CONGESTION") {
      console.log("⚠️ CALL CONGESTION");
    }

    if (event.DialStatus === "CHANUNAVAIL") {
      console.log("❌ CHANNEL UNAVAILABLE");
    }

    if (event.DialStatus === "CANCEL") {
      console.log("❌ CALL CANCELLED");
    }
  }

  if (eventName === "BridgeEnter") {
    console.log("🔗 BRIDGE ENTER");

    console.log("Channel        :", event.Channel);
    console.log("BridgeUniqueID :", event.BridgeUniqueid);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("LinkedID       :", event.Linkedid);
  }

  if (eventName === "BridgeLeave") {
    console.log("🔗 BRIDGE LEAVE");

    console.log("Channel        :", event.Channel);
    console.log("BridgeUniqueID :", event.BridgeUniqueid);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("LinkedID       :", event.Linkedid);
  }

  if (eventName === "Hangup") {
    console.log("☎️ HANGUP");

    console.log("Channel        :", event.Channel);
    console.log("Cause          :", event.Cause);
    console.log("Cause Text     :", event["Cause-txt"]);
    console.log("UniqueID       :", event.Uniqueid);
    console.log("LinkedID       :", event.Linkedid);
    console.log("CallerIDNum    :", event.CallerIDNum);
    console.log("CallerIDName   :", event.CallerIDName);
  }
});

ami.keepConnected();

export default ami;
