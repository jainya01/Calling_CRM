import { useEffect, useState } from "react";
import "../../App.css";
import { authHeader } from "../../utils/authHeader";
import axios from "axios";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBell, faEye, faEyeSlash } from "@fortawesome/free-solid-svg-icons";
import { ToastContainer, toast } from "react-toastify";

function CallingIntegrationEdit() {
  const API_URL = import.meta.env.VITE_API_URL;

  const navigate = useNavigate();
  const { id } = useParams();
  const [showPassword, setShowPassword] = useState(false);
  const [selectedCallers, setSelectedCallers] = useState([]);
  const [caller, setCaller] = useState([]);

  const [formData, setFormData] = useState({
    provider_name: "",
    sip_server: "",
    sip_port: "",
    sip_username: "",
    sip_password: "",
    api_url: "",
    api_key: "",
    api_secret: "",
    status: "",
    notes: "",
  });

  const {
    provider_name,
    sip_server,
    sip_port,
    sip_username,
    sip_password,
    api_url,
    api_key,
    api_secret,
    status,
    notes,
  } = formData;

  const [errors, setErrors] = useState({});

  const validateForm = () => {
    let newErrors = {};

    if (!formData.provider_name.trim()) {
      newErrors.provider_name = "Provider Name is required";
    }

    if (!formData.sip_server.trim()) {
      newErrors.sip_server = "SIP Server is required";
    }

    if (!formData.sip_port) {
      newErrors.sip_port = "SIP Port is required";
    }

    if (!formData.sip_username.trim()) {
      newErrors.sip_username = "SIP Username is required";
    }

    if (!formData.status) {
      newErrors.status = "Status is required";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      await axios.put(`${API_URL}/callingintegrationupdate/${id}`, formData, {
        headers: authHeader(),
      });

      toast.success("Calling Integration updated successfully");
      setTimeout(() => {
        navigate("/admin/calling-settings");
      }, 700);
    } catch (error) {
      console.error("error", error);
      toast.error("Failed to update settings");
    }
  };

  const onInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [name]: "",
    }));
  };

  useEffect(() => {
    const combinedata = async () => {
      try {
        const [callerRes, apiRes] = await Promise.allSettled([
          axios.get(`${API_URL}/allcallers`, {
            headers: authHeader(),
          }),
          axios.get(`${API_URL}/somecallingapis/${id}`, {
            headers: authHeader(),
          }),
        ]);

        if (callerRes.status === "fulfilled") {
          setCaller(callerRes.value.data.data);
        } else {
          console.error("Caller API failed:", callerRes.reason);
        }

        if (apiRes.status === "fulfilled") {
          const data = apiRes.value.data?.result;
          setFormData({
            provider_name: data?.provider_name || "",
            sip_server: data?.sip_server || "",
            sip_port: data?.sip_port || "",
            sip_username: data?.sip_username || "",
            sip_password: data?.sip_password || "",
            api_url: data?.api_url || "",
            api_key: data?.api_key || "",
            api_secret: data?.api_secret || "",
            callers_id: data?.callers_id || "",
            status: data?.status || "",
            notes: data?.notes || "",
          });

          if (data?.callers_id) {
            setSelectedCallers(data.callers_id.split(",").map(Number));
          }
        } else {
          console.error("Calling API failed:", apiRes.reason);
        }
      } catch (error) {
        console.error("Combined API error:", error);
      }
    };

    if (id) {
      combinedata();
    }
  }, [API_URL, id]);

  const handleCallerChange = (e, id) => {
    let updatedCallers;
    if (e.target.checked) {
      updatedCallers = [...selectedCallers, id];
    } else {
      updatedCallers = selectedCallers.filter((callerId) => callerId !== id);
    }

    setSelectedCallers(updatedCallers);
    setFormData((prev) => ({
      ...prev,
      callers_id: updatedCallers.join(","),
    }));

    setErrors((prev) => ({
      ...prev,
      callers_id: "",
    }));
  };

  return (
    <>
      <title>Calling Integration | Signal CRM</title>
      <meta
        name="description"
        content="Configure Generic SIP VoIP Integration settings including SIP credentials, API configuration, and webhook details for the CRM calling module."
      />

      <main className="content-wrapper">
        <div className="row g-2">
          <div className="container-fluid border-bottom bg-light py-2 mt-2">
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

          <div className="p-3 p-lg-3">
            <div className="row d-flex justify-content-center">
              <div className="p-lg-3">
                <div className="col-12">
                  <div className="card shadow border-0">
                    <div className="card-header profile-header">
                      Calling Integration Edit: {formData.provider_name}
                    </div>

                    <div className="card-body">
                      <form onSubmit={handleFormSubmit}>
                        <div className="row">
                          <div className="col-md-6 mb-3">
                            <label
                              className="form-label"
                              htmlFor="provider_name"
                            >
                              Provider Name
                              <span className="text-danger fw-bold ms-1">
                                *
                              </span>
                            </label>
                            <input
                              type="text"
                              id="provider_name"
                              name="provider_name"
                              className="form-control sector-wise mb-1"
                              placeholder="Provider Name"
                              value={provider_name}
                              onChange={onInputChange}
                            />
                            {errors.provider_name && (
                              <small className="text-danger">
                                {errors.provider_name}
                              </small>
                            )}
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="sip_server">
                              SIP Server / Domain
                              <span className="text-danger fw-bold ms-1">
                                *
                              </span>
                            </label>
                            <input
                              type="text"
                              id="sip_server"
                              name="sip_server"
                              className="form-control sector-wise mb-1"
                              placeholder="Enter SIP Server"
                              value={sip_server}
                              onChange={onInputChange}
                              required
                            />

                            {errors.sip_server && (
                              <small className="text-danger">
                                {errors.sip_server}
                              </small>
                            )}
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="sip_port">
                              SIP Port
                              <span className="text-danger fw-bold ms-1">
                                *
                              </span>
                            </label>
                            <input
                              type="number"
                              id="sip_port"
                              name="sip_port"
                              className="form-control sector-wise mb-1"
                              placeholder="5060"
                              value={sip_port}
                              onChange={onInputChange}
                              required
                            />

                            {errors.sip_port && (
                              <small className="text-danger">
                                {errors.sip_port}
                              </small>
                            )}
                          </div>

                          <div className="col-md-6 mb-3">
                            <label
                              className="form-label"
                              htmlFor="sip_username"
                            >
                              SIP Username
                              <span className="text-danger fw-bold ms-1">
                                *
                              </span>
                            </label>
                            <input
                              type="text"
                              id="sip_username"
                              name="sip_username"
                              className="form-control sector-wise mb-1"
                              placeholder="Enter SIP Username"
                              value={sip_username}
                              onChange={onInputChange}
                              required
                            />

                            {errors.sip_username && (
                              <small className="text-danger">
                                {errors.sip_username}
                              </small>
                            )}
                          </div>

                          <div
                            className="col-md-6 mb-3"
                            style={{ position: "relative" }}
                          >
                            <label className="form-label" htmlFor="password">
                              Password
                            </label>
                            <input
                              id="sip_password"
                              name="sip_password"
                              type={showPassword ? "text" : "password"}
                              className="form-control sector-wise mb-1"
                              placeholder="Enter SIP Password"
                              value={sip_password}
                              onChange={onInputChange}
                              autoComplete="new-password"
                            />

                            {errors.sip_password && (
                              <small className="text-danger">
                                {errors.sip_password}
                              </small>
                            )}

                            <span
                              className="eye-login1 me-1"
                              onClick={() => setShowPassword(!showPassword)}
                            >
                              <FontAwesomeIcon
                                icon={showPassword ? faEyeSlash : faEye}
                                className="me-1"
                              />
                            </span>
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="api_url">
                              API URL
                            </label>
                            <input
                              type="text"
                              id="api_url"
                              name="api_url"
                              className="form-control sector-wise"
                              placeholder="https://example.com/api"
                              value={api_url}
                              onChange={onInputChange}
                            />
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="api_key">
                              API Key
                            </label>
                            <input
                              type="text"
                              id="api_key"
                              name="api_key"
                              className="form-control sector-wise"
                              placeholder="Enter API Key"
                              value={api_key}
                              onChange={onInputChange}
                            />
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="api_secret">
                              API Secret
                            </label>
                            <input
                              type="text"
                              id="api_secret"
                              name="api_secret"
                              className="form-control sector-wise"
                              placeholder="Enter API Secret"
                              value={api_secret}
                              onChange={onInputChange}
                            />
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label">
                              Select Callers{" "}
                              <span className="text-danger fw-bold">*</span>
                            </label>
                            <div className="d-flex flex-wrap align-items-center gap-3">
                              {caller.length > 0 ? (
                                caller.map((item) => (
                                  <div
                                    className="form-check d-flex align-items-center mb-0"
                                    key={item.id}
                                  >
                                    <input
                                      className="form-check-input me-1 mt-0"
                                      type="checkbox"
                                      id={`caller-${item.id}`}
                                      value={item.id}
                                      checked={selectedCallers.includes(
                                        item.id,
                                      )}
                                      onChange={(e) =>
                                        handleCallerChange(e, item.id)
                                      }
                                    />

                                    <label
                                      className="form-check-label text-nowrap"
                                      htmlFor={`caller-${item.id}`}
                                    >
                                      {item.fullname}
                                    </label>
                                  </div>
                                ))
                              ) : (
                                <p className="text-muted mb-0">
                                  No callers found
                                </p>
                              )}
                            </div>

                            {errors.callers_id && (
                              <small className="text-danger">
                                {errors.callers_id}
                              </small>
                            )}
                          </div>

                          <div className="col-md-6 mb-3">
                            <label className="form-label" htmlFor="api_secret">
                              Status
                              <span className="text-danger fw-bold ms-1">
                                *
                              </span>
                            </label>
                            <select
                              className="form-select sector-wise"
                              name="status"
                              value={status}
                              onChange={onInputChange}
                              required
                            >
                              <option value="" hidden>
                                Select Status
                              </option>
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          </div>

                          <div className="col-12 mb-3">
                            <label className="form-label" htmlFor="notes">
                              Notes (Optional)
                            </label>
                            <textarea
                              id="notes"
                              name="notes"
                              className="form-control sector-wise"
                              placeholder="Enter Notes..."
                              style={{ height: "60px" }}
                              value={notes}
                              onChange={onInputChange}
                            />
                          </div>

                          <div className="col-md-6 d-flex flex-column">
                            <div>
                              <button
                                type="submit"
                                className="btn btn-success mb-2 submit-btn"
                              >
                                Save Settings
                              </button>
                            </div>

                            <Link
                              className="text-success"
                              to="/admin/calling-settings"
                            >
                              Back
                            </Link>
                          </div>
                        </div>
                      </form>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <ToastContainer position="bottom-right" autoClose={1500} />
        </div>
      </main>
    </>
  );
}

export default CallingIntegrationEdit;
