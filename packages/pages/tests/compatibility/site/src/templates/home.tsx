import * as React from "react";
import "../style.css";

export const config = { hydrate: false };
export const getPath = () => "index.html";

const Home = () => <h1>All stores</h1>;
export default Home;
