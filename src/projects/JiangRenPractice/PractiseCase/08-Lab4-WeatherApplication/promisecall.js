const apiKey = "YOUR_API_KEY";
const weatherDataEl = document.querySelector(".weather-data");
const cityInputEl = document.getElementById("city-input");
const formEl = document.querySelector("form");
const getWeatherData = async (cityValue) => {
  const apiUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(cityValue)}&appid=${apiKey}&units=metric`;
  console.log("city", cityValue);

  try {
    const response = await fetch(apiUrl);
    if (!response.ok) {
      throw new Error("City not found");
    }
    const data = await response.json();
    const iconWrap = weatherDataEl.querySelector(".icon");
    iconWrap.textContent = "";
    const img = document.createElement("img");
    img.src = `https://openweathermap.org/img/wn/${encodeURIComponent(data.weather[0].icon)}@2x.png`;
    img.alt = String(data.weather[0].description || "");
    iconWrap.appendChild(img);
    weatherDataEl.querySelector(
      ".temperature"
    ).textContent = `${data.main.temp} °C`;
    weatherDataEl.querySelector(".description").textContent =
      data.weather[0].description;
    const detailsEl = weatherDataEl.querySelector(".details");
    detailsEl.textContent = "";
    detailsEl.append(`Humidity: ${data.main.humidity}%`, document.createElement("br"), `Wind Speed: ${data.wind.speed} m/s`);
  } catch (error) {
    console.error("Error fetching weather data:", error);
  }
};

formEl.addEventListener("submit", (event) => {
  event.preventDefault();
  const cityValue = cityInputEl.value;
  getWeatherData(cityValue);
});
