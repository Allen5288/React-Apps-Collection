import "./styles.css";
import { Suspense, lazy } from "react";
import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import ReactIntro from "./projects/ReactIntroPage/reactIntro.js";
import AppHeader from "./projects/AppHeader/AppHeader.jsx";

const Home = lazy(() => import("./projects/HomePage/home.js"));
const ReactEssentials = lazy(() => import("./projects/00-SmallProject/ReactEssentials/reactEssentials.jsx"));
const TicTacToe = lazy(() => import("./projects/00-SmallProject/TicTacToe/ticTacToe.jsx"));
const InvestmentCalculator = lazy(() => import("./projects/00-SmallProject/InvestmentCalculator/InvestmentCalculator.jsx"));
const StyleAuthInput = lazy(() => import("./projects/00-SmallProject/StyleAuthInput/StyleAuthInput.jsx"));
const RefPortalPlayers = lazy(() => import("./projects/01-MiddleProject/RefPortalPlayers/RefPortalPlayers.jsx"));
const TailWindProjectManagement = lazy(() => import("./projects/01-MiddleProject/TailWindProjectManagement/TailWindProjectManagement.jsx"));
const ContextShoppingCart = lazy(() => import("./projects/01-MiddleProject/ContextShoppingCart/contextShoppingCart.jsx"));
const SideEffectChooseDestination = lazy(() => import("./projects/01-MiddleProject/SideEffectChooseDestination/sideEffectChooseDestination.jsx"));
const QuizApp = lazy(() => import("./projects/01-MiddleProject/QuizApp/QuizApp.jsx"));
const CodeComparatorPage = lazy(() => import("./projects/00-SmallProject/CodeCompare/CodeComparatorPage.jsx"));
const SalaryCalculator = lazy(() => import("./projects/00-SmallProject/SalaryCalculateApp/SalaryCalculator.jsx"));
const CurrencyExchange = lazy(() => import("./projects/00-SmallProject/CurrencyExchange/CurrencyExchange.jsx"));
const JiangRenPractice = lazy(() => import("./projects/JiangRenPractice/JiangRenPractice.jsx"));
const ReactLiveCoding = lazy(() => import("./projects/ReactLiveCoding/ReactLiveCoding.jsx"));
const WeatherApp = lazy(() => import("./projects/01-MiddleProject/00-WeatherApp/WeatherApp.jsx"));
const MyToyRobot = lazy(() => import("./projects/02-LargeProject/01-MyToyRobot/MyToyRobot.jsx"));
const ReduxBookLibrary = lazy(() => import("./projects/01-MiddleProject/06-ReduxBookLibrary/ReduxBookLibrary.jsx"));
const CMS = lazy(() => import("./projects/03-BackendRequiredProject/01-CMS-FE/CMS.jsx"));
const ImageUpload = lazy(() => import("./projects/03-BackendRequiredProject/02-ImageUploadApp/ImageUpload.jsx"));
const ReduxLoginApp = lazy(() => import("./projects/01-MiddleProject/07-ReduxLoginApp/ReduxLoginApp.jsx"));
const ProductManagementApp = lazy(() => import("./projects/03-BackendRequiredProject/03-ProductManagementApp/ProductManagementApp.jsx"));
const CafeOrderBoard = lazy(() => import("./projects/00-SmallProject/CafeOrderBoard/CafeOrderBoard.jsx"));
const DebouncedSearch = lazy(() => import("./projects/00-SmallProject/DebouncedSearch/DebouncedSearch.jsx"));
const SalonBooking = lazy(() => import("./projects/00-SmallProject/SalonBooking/SalonBooking.jsx"));
const ShopCatalogue = lazy(() => import("./projects/00-SmallProject/ShopCatalogue/ShopCatalogue.jsx"));
const BikeRepairBoard = lazy(() => import("./projects/00-SmallProject/BikeRepairBoard/BikeRepairBoard.jsx"));
const FloristOrderBoard = lazy(() => import("./projects/00-SmallProject/FloristOrderBoard/FloristOrderBoard.jsx"));
const BakeryPreorderBoard = lazy(() => import("./projects/00-SmallProject/BakeryPreorderBoard/BakeryPreorderBoard.jsx"));
const DogGroomingBoard = lazy(() => import("./projects/00-SmallProject/DogGroomingBoard/DogGroomingBoard.jsx"));
const PlantNurseryBoard = lazy(() => import("./projects/00-SmallProject/PlantNurseryBoard/PlantNurseryBoard.jsx"));

export default function App() {
  // Always use /React-Apps-Collection as basename for both development and production
  const basename = "/React-Apps-Collection/";

  return (
    <Router basename={basename}>
      <AppHeader />
      <Suspense fallback={<div style={{ padding: "2rem", textAlign: "center" }}>Loading…</div>}>
        <Routes>
          <Route path="/" element={<ReactIntro />} />
          <Route path="/home" element={<Home />} />
          <Route path="/salonBooking" element={<SalonBooking />} />
          <Route path="/shopCatalogue" element={<ShopCatalogue />} />
          <Route path="/cafeOrderBoard" element={<CafeOrderBoard />} />
          <Route path="/bikeRepairBoard" element={<BikeRepairBoard />} />
          <Route path="/floristOrderBoard" element={<FloristOrderBoard />} />
          <Route path="/bakeryPreorderBoard" element={<BakeryPreorderBoard />} />
          <Route path="/dogGroomingBoard" element={<DogGroomingBoard />} />
          <Route path="/plantNurseryBoard" element={<PlantNurseryBoard />} />
          <Route path="/debouncedSearch" element={<DebouncedSearch />} />
          <Route path="/reactEssentials" element={<ReactEssentials />} />
          <Route path="/ticTacToe" element={<TicTacToe />} />
          <Route path="/investmentCalculator" element={<InvestmentCalculator />} />
          <Route path="/styleAuthInput" element={<StyleAuthInput />} />
          <Route path="/refPortalPlayers" element={<RefPortalPlayers />} />
          <Route path="/tailWindProjectManagement" element={<TailWindProjectManagement />} />
          <Route path="/contextShoppingCart" element={<ContextShoppingCart />} />
          <Route path="/sideEffectChooseDestination" element={<SideEffectChooseDestination />} />
          <Route path="/quizApp" element={<QuizApp />} />
          <Route path="/compareCode" element={<CodeComparatorPage />} />
          <Route path="/salaryCalculator" element={<SalaryCalculator />} />
          <Route path="/currencyExchange" element={<CurrencyExchange />} />
          <Route path="/reduxBookLibrary" element={<ReduxBookLibrary />} />
          <Route path="/reduxLoginApp" element={<ReduxLoginApp />} />
          <Route path="/weatherApp" element={<WeatherApp />} />
          <Route path="/myToyRobot" element={<MyToyRobot />} />
          <Route path="/cms/*" element={<CMS />} />
          <Route path="/imageUpload" element={<ImageUpload />} />
          <Route path="/productManagement/*" element={<ProductManagementApp />} />
          <Route path="/jiangRenPractice/*" element={<JiangRenPractice />} />
          <Route path="/reactLiveCoding/*" element={<ReactLiveCoding />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
