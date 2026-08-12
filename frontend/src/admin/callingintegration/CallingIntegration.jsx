import { useEffect, useMemo, useRef, useState } from "react";
import "../../App.css";
import { authHeader } from "../../utils/authHeader";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBell, faEdit } from "@fortawesome/free-solid-svg-icons";
import { createPortal } from "react-dom";

function CallingIntegration() {
  const API_URL = import.meta.env.VITE_API_URL;

  const [calls, setCalls] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const menuRef = useRef(null);

  useEffect(() => {
    const allData = async () => {
      try {
        const [callRes] = await Promise.allSettled([
          axios.get(`${API_URL}/callingintegrationget`, {
            headers: authHeader(),
          }),
        ]);

        if (callRes.status === "fulfilled") {
          setCalls(callRes.value.data.result || []);
        }
      } catch (error) {
        console.error("error", error);
      }
    };

    allData();
  }, [API_URL]);

  const keyword = search.toLowerCase();

  const filteredCalls = useMemo(() => {
    return calls.filter((item) => {
      return item.provider_name?.toLowerCase().includes(keyword);
    });
  }, [calls, keyword]);

  const itemsPerPage = 14;
  const totalPages = Math.ceil(filteredCalls.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedData = filteredCalls.slice(startIndex, endIndex);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const [showIntegrationMenu, setShowIntegrationMenu] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInsideButton = dropdownRef.current?.contains(event.target);
      const clickedInsideMenu = menuRef.current?.contains(event.target);
      if (!clickedInsideButton && !clickedInsideMenu) {
        setShowIntegrationMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const [dropdownPosition, setDropdownPosition] = useState({
    top: 0,
    left: 0,
  });

  const updateDropdownPosition = () => {
    const button = dropdownRef.current?.querySelector("button");
    if (!button) {
      return;
    }
    const rect = button.getBoundingClientRect();
    const dropdownWidth = 165;
    setDropdownPosition({
      top: rect.bottom + 6,
      left: rect.right - dropdownWidth,
    });
  };

  return (
    <>
      <title>Services Management | Signal CRM</title>
      <meta
        name="description"
        content="Manage services in Signal CRM including Hajj, Umrah, Packages, Medical, and Ticket services. View status, activate or update service settings."
      />

      <main className="content-wrapper">
        <div className="container-fluid border-bottom bg-light py-2">
          <div className="row align-items-center">
            <div className="col-10 col-md-11">
              <div className="row align-items-center">
                <div className="col-9 col-md-8 col-lg-4">
                  <input
                    type="search"
                    className="form-control sector-wise"
                    placeholder="Search by provider name"
                    aria-label="Search by provider name"
                    style={{ height: "37px" }}
                    value={search}
                    onChange={(e) => setSearch(e.target.value.trim())}
                  />
                </div>
              </div>
            </div>

            <div className="col-2 col-md-1 d-flex justify-content-end align-items-center">
              <button className="btn border-0 position-relative">
                <FontAwesomeIcon icon={faBell} />
                <span className="notification-corner bg-danger">0</span>
              </button>

              <span className="text-nowrap ms-2 date-days">
                {new Date()
                  .toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "2-digit",
                    month: "short",
                  })
                  .replace(",", "")}
              </span>
            </div>
          </div>
        </div>

        <div className="p-2 p-lg-3">
          <div className="d-flex flex-wrap flex-row justify-content-between align-items-center align-items-md-center mb-1 mt-3">
            <div>
              <h5 className="fw-bold overview-dashboard">
                Calling API Integration
              </h5>
            </div>

            <div className="d-flex flex-wrap gap-2 mb-2">
              <div className="integration-dropdown" ref={dropdownRef}>
                <button
                  type="button"
                  className="btn user-added-btn"
                  onClick={() => {
                    if (!showIntegrationMenu) {
                      updateDropdownPosition();
                    }

                    setShowIntegrationMenu((prev) => !prev);
                  }}
                >
                  + Add Integration
                  <span className="ms-2">
                    {showIntegrationMenu ? "▲" : "▼"}
                  </span>
                </button>

                {showIntegrationMenu &&
                  createPortal(
                    <div
                      ref={menuRef}
                      className="integration-dropdown-menu"
                      style={{
                        position: "fixed",
                        top: `${dropdownPosition.top}px`,
                        left: `${dropdownPosition.left}px`,
                      }}
                    >
                      <button
                        type="button"
                        className="integration-dropdown-item"
                        onClick={() => {
                          setShowIntegrationMenu(false);
                          navigate("/admin/calling-settings/create");
                        }}
                      >
                        Add VOIP
                      </button>

                      <button
                        type="button"
                        className="integration-dropdown-item"
                        onClick={() => {
                          setShowIntegrationMenu(false);
                          navigate("/admin/calling-settings/api");
                        }}
                      >
                        Add API
                      </button>
                    </div>,
                    document.body,
                  )}
              </div>
            </div>
          </div>

          <div className="row g-2">
            <div className="col-12">
              <div className="card shadow-sm border rounded-3 h-100">
                <div className="card-body p-0">
                  <div className="table-wrapper">
                    <div className="table-responsive custom-scrollbar">
                      <table className="table table-striped mb-0">
                        <thead className="table-secondary header-table text-nowrap">
                          <tr>
                            <th className="ps-2">#</th>
                            <th>Provider Name</th>
                            <th>STATUS</th>
                            <th>ACTION</th>
                          </tr>
                        </thead>
                        <tbody className="body-table">
                          {Array.isArray(paginatedData) &&
                          paginatedData.length > 0 ? (
                            paginatedData.map((item, index) => (
                              <tr key={index}>
                                <td>
                                  {(currentPage - 1) * itemsPerPage + index + 1}
                                </td>

                                <td>
                                  <Link
                                    to={
                                      item.integration_type?.toUpperCase() ===
                                      "API"
                                        ? `/admin/calling-settings/api/edit/${item.id}`
                                        : `/admin/calling-settings/edit/${item.id}`
                                    }
                                    className="text-decoration-none text-dark"
                                  >
                                    <span className="short-name fw-bold">
                                      {item.provider_name || "--"}
                                    </span>
                                  </Link>
                                </td>

                                <td
                                  className={
                                    item.status === "Active"
                                      ? "convert-no"
                                      : "convert-call"
                                  }
                                >
                                  <div className="d-flex align-items-center">
                                    <div
                                      className={`me-1 ${
                                        item.status === "Active"
                                          ? "custom-success"
                                          : "custom-active"
                                      }`}
                                    ></div>

                                    <span className="action-state">
                                      {item.status || "N/A"}
                                    </span>
                                  </div>
                                </td>

                                <td className="text-start ps-4">
                                  <span className="d-flex flex-row flex-nowrap">
                                    <Link
                                      to={
                                        item.integration_type?.toUpperCase() ===
                                        "API"
                                          ? `/admin/calling-settings/api/edit/${item.id}`
                                          : `/admin/calling-settings/edit/${item.id}`
                                      }
                                      title="Edit"
                                    >
                                      <FontAwesomeIcon
                                        icon={faEdit}
                                        className="icons-color"
                                      />
                                    </Link>
                                  </span>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td
                                colSpan="4"
                                className="text-center py-3 fw-bold text-muted"
                              >
                                No calling available
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

export default CallingIntegration;
