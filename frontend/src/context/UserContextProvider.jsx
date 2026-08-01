import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import UserContext from "./UserContext";

export const UserProvider = ({ children }) => {
  const API_URL = import.meta.env.VITE_API_URL;

  const [followupCount, setFollowupCount] = useState(0);
  const [followupCustomers, setFollowupCustomers] = useState([]);

  const convertTo24Hour = (time12h) => {
    if (!time12h) return null;
    const [time, modifier] = time12h.trim().split(" ");
    if (!time || !modifier) return null;
    let [hours, minutes] = time.split(":");
    hours = parseInt(hours, 10);

    if (modifier.toUpperCase() === "PM" && hours !== 12) {
      hours += 12;
    }

    if (modifier.toUpperCase() === "AM" && hours === 12) {
      hours = 0;
    }

    return `${String(hours).padStart(2, "0")}:${minutes}:00`;
  };

  const fetchFollowups = useCallback(async () => {
    try {
      const token =
        localStorage.getItem("adminToken") ||
        localStorage.getItem("callerToken");

      const res = await axios.get(`${API_URL}/allcustomers`);
      const user = {
        id: Number(localStorage.getItem("id")),
        role: localStorage.getItem("role"),
      };

      let customers = res.data.result || [];

      if (user.role === "caller") {
        customers = customers.filter(
          (item) => Number(item.caller_id) === user.id,
        );
      }

      const now = new Date();
      const dueCustomers = customers.filter((item) => {
        if (
          !item.schedule_date ||
          !item.schedule_time ||
          item.status !== "Follow-up Pending"
        ) {
          return false;
        }

        const time24 = convertTo24Hour(item.schedule_time);
        if (!time24) {
          return false;
        }

        const scheduleDateTime = new Date(
          `${item.schedule_date.split("T")[0]}T${time24}`,
        );

        if (isNaN(scheduleDateTime.getTime())) {
          return false;
        }

        return scheduleDateTime <= now && Number(item.call_count) < 5;
      });

      setFollowupCustomers(dueCustomers);
      setFollowupCount(dueCustomers.length);
    } catch (error) {
      if (error.response?.status === 401) {
        localStorage.removeItem("adminToken");
        localStorage.removeItem("callerToken");
        localStorage.removeItem("role");
        localStorage.removeItem("id");
        return;
      }

      console.error("Followup fetch error:", error);
    }
  }, [API_URL]);

  useEffect(() => {
    fetchFollowups();
    const interval = setInterval(fetchFollowups, 30000);
    return () => clearInterval(interval);
  }, [fetchFollowups]);

  return (
    <UserContext.Provider
      value={{
        followupCount,
        followupCustomers,
        refreshFollowups: fetchFollowups,
      }}
    >
      {children}
    </UserContext.Provider>
  );
};
