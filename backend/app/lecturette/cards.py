"""50 authentic SSB GTO Lecturette cards (200 topics) + custom card generator.

Each card holds 4 topics matching real GTO chits:
1. Easy / Everyday — one narrow or easy topic the candidate can always pick
2. Social / Economic
3. Defence / Current Affairs
4. Abstract / Conceptual

Social and defence titles are drawn from 2026–January 2027 SSB current-affairs
briefs, including January 2027 defence and national news.
"""

from __future__ import annotations

import random
from typing import Any

_EASY_TOPICS: list[str] = [
    "Importance of Discipline",
    "My Role Model",
    "Benefits of Playing Team Sports",
    "Time Management for Students",
    "My Hometown and Its Culture",
    "Physical Fitness in Daily Life",
    "Value of Friendship",
    "Reading Habits in the Digital Era",
    "My Favourite Book or Movie",
    "Tourism in India",
    "Healthy Lifestyle Habits",
    "Importance of Public Speaking",
    "My School Days",
    "Morning Walk vs. Evening Exercise",
    "Importance of Punctuality",
    "Travelling as a Form of Education",
    "My Favourite Festival",
    "Cooking as a Life Skill",
    "Value of Hobbies",
    "Importance of Sleep",
    "Joint Family vs. Nuclear Family",
    "Learning a New Language",
    "Outdoor Games vs. Video Games",
    "Importance of Savings",
    "My First Solo Journey",
    "Volunteering and Community Service",
    "Public Transport in My City",
    "Role of Music in Life",
    "My Favourite Sport",
    "Hostel Life vs. Home Life",
    "Digital Detox",
    "Financial Literacy for Youth",
    "Gardening and Green Spaces",
    "Value of Teamwork",
    "Importance of Road Safety",
    "My Memorable Vacation",
    "Balancing Studies and Sports",
    "Importance of First Aid",
    "Plastic-Free Habits",
    "Civic Sense in India",
    "Respect for Elders",
    "Cycling for Urban Commutes",
    "Power of Gratitude",
    "Dealing with Exam Stress",
    "My Dream Destination",
    "Role of Teachers in Shaping Character",
    "Small Habits That Build Confidence",
    "Importance of Hydration and Nutrition",
    "Why Reading the Newspaper Matters",
    "Why Communication Matters",
]

_SOCIAL_TOPICS: list[str] = [
    "Semiconductor Manufacturing in India",
    "E20 Petrol and the Energy Transition",
    "Electric Vehicles in India",
    "Digital India and UPI at Scale",
    "Delimitation and Fair Representation",
    "Women's Reservation in Legislatures",
    "El Nino and India's Monsoon",
    "Deepfakes and AI Misinformation",
    "Green Hydrogen Mission",
    "Exam Integrity and Paper Leaks",
    "Assam Floods and Disaster Preparedness",
    "Gig Workers and Social Security",
    "Critical Minerals and Rare Earths",
    "Blue Economy of India",
    "Children's Safety Online",
    "High Seas Treaty and Ocean Governance",
    "India-EU Trade Agreement",
    "India-Canada Trade Talks",
    "APAAR ID and Digital Education",
    "Lakhpati Didi and Rural Women",
    "Mental Health of India's Youth",
    "Climate Change and Extreme Weather",
    "Water Security and Conservation",
    "National Education Policy in Action",
    "Sports Culture after Asian Games 2026",
    "Commonwealth Games 2026 and Indian Sport",
    "Startup Ecosystem in India",
    "Data Privacy for Indian Citizens",
    "Fake News and Media Literacy",
    "Women Empowerment in Rural India",
    "Unemployment and Skill Development",
    "Healthcare Access in Rural India",
    "Air Pollution in Northern India",
    "Urban Flooding and Drainage Systems",
    "Food Waste and Civic Responsibility",
    "Road Safety Reforms in India",
    "Primary Education Quality in India",
    "Telemedicine in Remote Areas",
    "Solar Energy Transition in India",
    "MSMEs and Rural Employment",
    "Women in STEM Careers",
    "Organic Farming: Opportunities and Limits",
    "Plastic Waste Management",
    "Affordable Housing in Metro Cities",
    "Cyber Fraud and Online Scams",
    "PESA and Local Self-Governance",
    "Project Cheetah and Wildlife Conservation",
    "Green Steel and Clean Industry",
    "Satellite Internet and Digital Access",
    "National Quantum Mission",
]

_DEFENCE_TOPICS: list[str] = [
    "India's Defence Budget 2026-27",
    "Theatre Commands and Jointness",
    "Agnipath Scheme: Review and Impact",
    "AI and Autonomous Systems in Warfare",
    "Drone Warfare and Counter-Drone Systems",
    "Indigenisation of Defence Production",
    "India's Defence Exports",
    "Cyber Security as National Defence",
    "Space Power and Military Satellites",
    "Gaganyaan and India's Human Spaceflight",
    "Border Infrastructure along the LAC",
    "India-China Relations and the LAC",
    "Neighbourhood First Policy",
    "QUAD and the Indo-Pacific",
    "Maritime Security in the Indian Ocean",
    "MAHASAGAR and India's Ocean Vision",
    "Women Officers in Combat Roles",
    "Mission Sudarshan Chakra",
    "India's BRICS Chairship 2026",
    "Energy Security after the Hormuz Crisis",
    "West Asia Conflict and India's Interests",
    "The Mecca Defence Pact",
    "India-US Defence Cooperation",
    "India-Japan Strategic Partnership",
    "India-Nepal Defence Cooperation",
    "Exercise Al Najah with Oman",
    "Joint Military Exercises of India",
    "114 Rafale Jets and the MRFA Deal",
    "Submarine Fleet and Project 75I",
    "Indigenous Warship Building",
    "Guided Pinaka and Rocket Artillery",
    "AMCA and India's Fifth-Generation Fighter",
    "Women Cadets from the NDA",
    "Disaster Relief by the Armed Forces",
    "High Altitude Logistics and Ladakh",
    "Nimmu-Padam-Darcha Road to Ladakh",
    "Vibrant Villages Programme",
    "Act East Policy and ASEAN",
    "BIMSTEC Security Cooperation",
    "India's Nuclear Doctrine",
    "Quantum Technology and National Security",
    "Semiconductor Supply Chains and Defence",
    "Critical Minerals for Defence",
    "Information Warfare and Deepfakes",
    "Coastal Security and Sea Vigil",
    "Strategic Autonomy in Foreign Policy",
    "UN Peacekeeping and India's Role",
    "Civil-Military Cooperation in Disasters",
    "Medium Transport Aircraft for the IAF",
    "Project Kusha and Air Defence",
]

_ABSTRACT_TOPICS: list[str] = [
    "Pen is Mightier than the Sword",
    "Leadership vs. Management",
    "Failure is the Stepping Stone to Success",
    "Ethics in the Age of Automation",
    "Change is the Only Constant",
    "Courage is Not the Absence of Fear",
    "Balance Between Ambition and Contentment",
    "Action Speaks Louder than Words",
    "Freedom Comes with Responsibility",
    "Quality Over Quantity",
    "Strength in Unity",
    "Silence Can Be Powerful",
    "Time Waits for None",
    "Patience Is a Strength",
    "Knowledge vs. Wisdom",
    "Consistency Beats Talent",
    "Trust Is Earned Slowly",
    "Technology: Servant or Master",
    "True Wealth Is Character",
    "Listening Is a Leadership Skill",
    "Simplicity Is the Ultimate Sophistication",
    "Hard Work vs. Smart Work",
    "Freedom of Speech and Its Limits",
    "Honesty Under Pressure",
    "Small Steps Create Big Change",
    "Competition vs. Collaboration",
    "Empathy in Decision Making",
    "Discipline Equals Freedom",
    "Success Without Integrity Is Hollow",
    "Power of Self-Awareness",
    "Tradition Meets Modernity",
    "Fear as a Motivator",
    "Adaptability in an Uncertain World",
    "Comfort Zone vs. Growth Zone",
    "Purpose Over Perfection",
    "Respect Cannot Be Demanded",
    "Gratitude and Resilience",
    "Humility in Success",
    "When Rules and Ethics Collide",
    "Solitude vs. Loneliness",
    "Criticism as a Mirror",
    "Speed vs. Accuracy",
    "Power of First Impressions",
    "Accountability Builds Culture",
    "Individualism vs. Duty to Society",
    "Innovation Starts with Curiosity",
    "Promises Made to Yourself",
    "Calmness Under Chaos",
    "Legacy Over Popularity",
    "Character Is What You Do Unseen",
]


def _assert_topic_banks() -> None:
    banks = (_EASY_TOPICS, _SOCIAL_TOPICS, _DEFENCE_TOPICS, _ABSTRACT_TOPICS)
    for bank in banks:
        if len(bank) != 50:
            raise ValueError(f"Lecturette topic bank must hold 50 titles, found {len(bank)}")
        if len(set(bank)) != 50:
            raise ValueError("Lecturette topic bank contains duplicate titles")


_assert_topic_banks()

LECTURETTE_CARDS: list[dict[str, Any]] = [
    {
        "id": f"card-{i + 1:02d}",
        "number": i + 1,
        "topics": [
            {"level": "Easy", "title": _EASY_TOPICS[i]},
            {"level": "Social / Economic", "title": _SOCIAL_TOPICS[i]},
            {"level": "Defence / Current Affairs", "title": _DEFENCE_TOPICS[i]},
            {"level": "Abstract / Conceptual", "title": _ABSTRACT_TOPICS[i]},
        ],
    }
    for i in range(50)
]


def build_custom_card() -> dict[str, Any]:
    """Generate a fresh random 4-topic card across Easy, Social, Defence, and Abstract."""
    return {
        "id": f"custom-{random.randint(1000, 9999)}",
        "number": 0,
        "is_custom": True,
        "topics": [
            {"level": "Easy", "title": random.choice(_EASY_TOPICS)},
            {"level": "Social / Economic", "title": random.choice(_SOCIAL_TOPICS)},
            {"level": "Defence / Current Affairs", "title": random.choice(_DEFENCE_TOPICS)},
            {"level": "Abstract / Conceptual", "title": random.choice(_ABSTRACT_TOPICS)},
        ],
    }
