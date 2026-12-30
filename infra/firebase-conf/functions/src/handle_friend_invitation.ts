import admin from "./firebase";
import * as functions from "firebase-functions";
import * as cors from "cors";
import { apiError } from "./api";

import {
  AnyScheduleData,
  FriendData,
  Version3ScheduleData,
  FriendInviteData,
} from "../utils/types";

const auth = admin.auth();
const firestore = admin.firestore();
const invitesCollection = firestore.collection(
  "friend-invites"
) as FirebaseFirestore.CollectionReference<FriendInviteData>;

const schedulesCollection = firestore.collection(
  "schedules"
) as FirebaseFirestore.CollectionReference<AnyScheduleData>;

const friendsCollection = firestore.collection(
  "friends"
) as FirebaseFirestore.CollectionReference<FriendData>;

const corsHandler = cors({ origin: true });

/* This endpoint is called when a user clicks on an invitation link - checks if invites are valid and handles accepting them*/
export const handleFriendInvitation = functions
  .region("us-east1")
  .https.onRequest(async (request, response) => {
    corsHandler(request, response, async () => {
      try {
        try {
          // This request should be made with content type is application/x-www-form-urlencoded.
          // This is done to prevent a pre-flight CORS request made to the firebase function
          // Refer: https://github.com/64json/gt-scheduler/pull/187#issuecomment-1496439246
          request.body = JSON.parse(request.body.data);
        } catch {
          return response.status(401).json(apiError("Bad request"));
        }
        const { inviteId, token } = request.body;

        if (!inviteId) {
          return response.status(401).json(apiError("invalid-invite"));
        }

        let friendToken: admin.auth.DecodedIdToken | undefined = undefined;
        try {
          friendToken = await auth.verifyIdToken(token);
        } catch {
          return response.status(401).json(apiError("user-not-found"));
        }

        const friendId = friendToken.uid;

        const inviteDoc = await invitesCollection.doc(inviteId).get();
        const inviteData = inviteDoc.data();
        if (!inviteData) {
          return response.status(400).json(apiError("invalid-invite"));
        }
        const { sender, term, versions } = inviteData;

        // Check if the link has expired
        const defaultValidDuration = 7 * 24 * 60 * 60;
        const validDuration = inviteData.validFor ?? defaultValidDuration;
        const diffInSecs =
          (new Date().getTime() - inviteData.created.toDate().getTime()) / 1000;
        if (diffInSecs >= validDuration) {
          await inviteDoc.ref.delete();
          return response.status(400).json(apiError("invite-expired"));
        }

        if (sender === friendId) {
          return response.status(400).json(apiError("accepting-self-schedule"));
        }

        const friendEmail = (await auth.getUser(friendId)).email;
        if (!friendEmail) {
          return response.status(400).json(apiError("friend-not-found"));
        }
        const senderUser = await auth.getUser(sender);
        const senderEmail = senderUser.email ?? "";

        // This writes the sender's whole schedule, and they may be editing it
        // right now. The transaction makes sure that no edit gets lost.
        const error = await firestore.runTransaction(async (transaction) => {
          const senderRef = schedulesCollection.doc(sender);
          const friendRef = friendsCollection.doc(friendId);
          // It has to be version 3, because an invite was sent from it
          const senderSchedule = (await transaction.get(senderRef)).data() as
            | Version3ScheduleData
            | undefined;
          const friendRecord: FriendData = (
            await transaction.get(friendRef)
          ).data() ?? { terms: {}, info: {} };

          // The sender may have deleted some of the schedules since
          const senderVersions = senderSchedule?.terms[term]?.versions ?? {};
          const sharedVersions = versions.filter((id) => senderVersions[id]);
          if (!senderSchedule || sharedVersions.length === 0) {
            return "invalid-invite";
          }
          if (
            sharedVersions.every(
              (id) =>
                senderVersions[id].friends?.[friendId]?.status === "Accepted"
            )
          ) {
            return "already-accepted-all";
          }

          sharedVersions.forEach((id) => {
            senderVersions[id].friends = {
              ...senderVersions[id].friends,
              [friendId]: { email: friendEmail, status: "Accepted" },
            };
          });

          friendRecord.terms[term] ??= { accessibleSchedules: {} };
          const { accessibleSchedules } = friendRecord.terms[term];
          accessibleSchedules[sender] = Array.from(
            new Set([...(accessibleSchedules[sender] ?? []), ...sharedVersions])
          );
          friendRecord.info[sender] ??= {
            email: senderEmail,
            name: senderUser.displayName ?? "",
          };

          transaction.set(friendRef, friendRecord);
          transaction.set(senderRef, senderSchedule);
          return null;
        });
        if (error !== null) {
          return response.status(400).json(apiError(error));
        }

        return response.status(202).send({ email: senderEmail, term });
      } catch (err) {
        console.log(err);
        return response.status(400).json(apiError("unkown-error"));
      }
    });
  });
