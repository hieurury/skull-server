import axios from "axios";
import "dotenv/config";

const API_KEY = process.env.OPEN_WEATHER_API_KEY;

export async function getWeather(city: string) {
  const { data } = await axios.get("https://api.openweathermap.org/data/2.5/weather", {
    params: {
      q: `${city}`,
      appid: API_KEY,
      units: "metric",
      lang: "vi",
    },
  });

  return {
    location: data.name,
    temp: data.main.temp,
    feelsLike: data.main.feels_like,
    humidity: data.main.humidity,
    description: data.weather[0].description,
    windSpeed: data.wind.speed,
  };
}